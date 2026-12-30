import { describe, expect, it } from "vite-plus/test";

import { publishToGitHub } from "@/index";

describe("publishToGitHub", () => {
	it("commits updated and deleted files via GitHub Git Data API", async () => {
		const calls: {
			url: string;
			method: string;
			auth: string | null;
			body?: unknown;
		}[] = [];

		const mockFetch = ((input: string | URL | Request, init?: RequestInit) => {
			const url =
				typeof input === "string"
					? input
					: input instanceof URL
						? input.href
						: input.url;
			const method = init?.method ?? "GET";
			const headers = new Headers(init?.headers);
			const body =
				typeof init?.body === "string"
					? (JSON.parse(init.body) as unknown)
					: undefined;
			calls.push({ url, method, auth: headers.get("Authorization"), body });

			if (url.endsWith("/git/refs/heads/main") && method === "GET") {
				return Promise.resolve(Response.json({ object: { sha: "base-sha" } }));
			}
			if (url.endsWith("/git/commits/base-sha")) {
				return Promise.resolve(
					Response.json({ tree: { sha: "base-tree-sha" } }),
				);
			}
			if (url.endsWith("/git/blobs")) {
				return Promise.resolve(Response.json({ sha: "blob-sha-1" }));
			}
			if (url.endsWith("/git/trees")) {
				return Promise.resolve(Response.json({ sha: "new-tree-sha" }));
			}
			if (url.endsWith("/git/commits") && method === "POST") {
				return Promise.resolve(
					Response.json({
						sha: "new-commit-sha",
						html_url:
							"https://github.com/kekkon-nexus/site/commit/new-commit-sha",
					}),
				);
			}
			if (url.endsWith("/git/refs/heads/main") && method === "PATCH") {
				return Promise.resolve(Response.json({ ref: "refs/heads/main" }));
			}
			return Promise.resolve(new Response("Not Found", { status: 404 }));
		}) as typeof fetch;

		const result = await publishToGitHub({
			repository: {
				provider: "github",
				owner: "kekkon-nexus",
				repo: "site",
				branch: "main",
			},
			user: {
				accessToken: "github_pat_test123",
				name: "Ryan",
				email: "ryan@example.com",
				provider: "github",
			},
			files: [
				{ fsPath: "index.md", status: "updated", content: "# Hello" },
				{ fsPath: "old.md", status: "deleted" },
			],
			message: "content: update home",
			fetchImpl: mockFetch,
		});

		expect(result).toEqual({
			commitSha: "new-commit-sha",
			url: "https://github.com/kekkon-nexus/site/commit/new-commit-sha",
		});
		expect(calls[0]?.auth).toBe("token github_pat_test123");

		const treeCall = calls.find((c) => c.url.endsWith("/git/trees"));
		expect(treeCall?.body).toEqual({
			base_tree: "base-tree-sha",
			tree: [
				{
					path: "content/index.md",
					mode: "100644",
					type: "blob",
					sha: "blob-sha-1",
				},
				{
					path: "content/old.md",
					mode: "100644",
					type: "blob",
					// oxlint-disable-next-line unicorn/no-null -- GitHub Git Trees API requires sha: null to delete a blob
					sha: null,
				},
			],
		});
	});
});
