import type { Repository, StudioUser } from "@/host";
import type { DraftStatus } from "@/tree";

export interface PublishFile {
	/** Path relative to the content directory (e.g. "index.md" or "blog/post.md") */
	fsPath: string;
	status: DraftStatus;
	content?: string;
	encoding?: "utf8" | "base64";
}

export interface PublishOptions {
	repository: Repository;
	user: StudioUser;
	files: PublishFile[];
	message: string;
	/** Subdirectory in the repo where content lives. Defaults to "content". */
	contentDir?: string;
	fetchImpl?: typeof fetch;
}

export interface PublishResult {
	commitSha: string;
	url: string;
}

function normalizeBaseApiUrl(instanceUrl?: string): string {
	const raw = (
		instanceUrl && instanceUrl.length > 0 ? instanceUrl : "https://github.com"
	).replace(/\/+$/u, "");
	const parsed = new URL(raw);
	return parsed.hostname === "github.com"
		? "https://api.github.com"
		: `${raw}/api/v3`;
}

function buildRepoFilePath(
	fsPath: string,
	rootDir?: string,
	contentDir = "content",
): string {
	const parts = [rootDir, contentDir, fsPath]
		.filter((part): part is string => Boolean(part && part.trim().length > 0))
		.map((part) => part.replaceAll(/^\/+|\/+$/gu, ""))
		.filter((part) => part.length > 0);
	return parts.join("/");
}

async function githubRequest<T>(
	fetchImpl: typeof fetch,
	url: string,
	token: string,
	init?: RequestInit,
): Promise<T> {
	const authHeader = token.startsWith("github_pat_")
		? `token ${token}`
		: `Bearer ${token}`;
	const headers = new Headers(init?.headers);
	headers.set("Authorization", authHeader);
	headers.set("Accept", "application/vnd.github.v3+json");
	headers.set("Content-Type", "application/json");
	const response = await fetchImpl(url, {
		...init,
		headers,
	});
	if (!response.ok) {
		const detail = await response.text().catch(() => response.statusText);
		throw new Error(`GitHub API ${response.status} on ${url}: ${detail}`);
	}
	return (await response.json()) as T;
}

export async function publishToGitHub(
	options: PublishOptions,
): Promise<PublishResult> {
	const { repository, user, files, message, contentDir = "content" } = options;
	const fetchImpl = options.fetchImpl ?? fetch;

	if (files.length === 0) {
		throw new Error("No files to publish.");
	}
	if (!repository.owner || !repository.repo || !repository.branch) {
		throw new Error(
			"Repository owner, repo, and branch are required to publish.",
		);
	}
	if (!user.accessToken) {
		throw new Error("Missing GitHub access token on StudioUser.");
	}

	const apiBase = normalizeBaseApiUrl(repository.instanceUrl);
	const repoBase = `${apiBase}/repos/${repository.owner}/${repository.repo}`;

	const ref = await githubRequest<{ object: { sha: string } }>(
		fetchImpl,
		`${repoBase}/git/refs/heads/${repository.branch}`,
		user.accessToken,
	);
	const baseSha = ref.object.sha;

	const baseCommit = await githubRequest<{ tree: { sha: string } }>(
		fetchImpl,
		`${repoBase}/git/commits/${baseSha}`,
		user.accessToken,
	);
	const baseTreeSha = baseCommit.tree.sha;

	const treeEntries: {
		path: string;
		mode: "100644";
		type: "blob";
		sha: string | null;
	}[] = [];

	for (const file of files) {
		const repoPath = buildRepoFilePath(
			file.fsPath,
			repository.rootDir,
			contentDir,
		);
		if (file.status === "deleted") {
			treeEntries.push({
				path: repoPath,
				mode: "100644",
				type: "blob",
				// oxlint-disable-next-line unicorn/no-null -- GitHub Git Trees API requires sha: null to delete a blob
				sha: null,
			});
			continue;
		}
		const blob = await githubRequest<{ sha: string }>(
			fetchImpl,
			`${repoBase}/git/blobs`,
			user.accessToken,
			{
				method: "POST",
				body: JSON.stringify({
					content: file.content ?? "",
					encoding: file.encoding ?? "utf8",
				}),
			},
		);
		treeEntries.push({
			path: repoPath,
			mode: "100644",
			type: "blob",
			sha: blob.sha,
		});
	}

	const newTree = await githubRequest<{ sha: string }>(
		fetchImpl,
		`${repoBase}/git/trees`,
		user.accessToken,
		{
			method: "POST",
			body: JSON.stringify({
				base_tree: baseTreeSha,
				tree: treeEntries,
			}),
		},
	);

	const newCommit = await githubRequest<{ sha: string; html_url?: string }>(
		fetchImpl,
		`${repoBase}/git/commits`,
		user.accessToken,
		{
			method: "POST",
			body: JSON.stringify({
				message,
				tree: newTree.sha,
				parents: [baseSha],
				author: {
					name: user.name,
					email: user.email,
					date: new Date().toISOString(),
				},
			}),
		},
	);

	await githubRequest(
		fetchImpl,
		`${repoBase}/git/refs/heads/${repository.branch}`,
		user.accessToken,
		{
			method: "PATCH",
			body: JSON.stringify({ sha: newCommit.sha }),
		},
	);

	const webBase = (
		repository.instanceUrl && repository.instanceUrl.length > 0
			? repository.instanceUrl
			: "https://github.com"
	).replace(/\/+$/u, "");
	return {
		commitSha: newCommit.sha,
		url:
			newCommit.html_url ??
			`${webBase}/${repository.owner}/${repository.repo}/commit/${newCommit.sha}`,
	};
}
