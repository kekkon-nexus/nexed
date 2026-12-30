import { describe, expect, it } from "vite-plus/test";

import { DraftStore } from "@/drafts";
import type { DatabaseItem, StudioHost } from "@/host";

function createTestHost(): {
	host: StudioHost;
	docs: Map<string, DatabaseItem>;
} {
	const docs = new Map<string, DatabaseItem>([
		[
			"index.md",
			{
				id: "home:index.md",
				fsPath: "index.md",
				title: "Home",
			},
		],
	]);

	const host: StudioHost = {
		meta: { dev: false, defaultLocale: "en" },
		on: {
			routeChange: () => {},
			mounted: () => {},
			beforeUnload: () => {},
			colorModeChange: () => {},
			manifestUpdate: () => {},
			documentUpdate: () => {},
			mediaUpdate: () => {},
			requestDocumentEdit: () => {},
		},
		ui: {
			colorMode: "light",
			activateStudio: () => {},
			deactivateStudio: () => {},
			expandSidebar: () => {},
			collapseSidebar: () => {},
			updateStyles: () => {},
		},
		repository: {
			provider: "github",
			owner: "kekkon-nexus",
			repo: "site",
			branch: "main",
		},
		user: {
			get: () => ({
				accessToken: "test-token",
				name: "Tester",
				email: "tester@example.com",
				provider: "github",
			}),
		},
		document: {
			db: {
				get: (fsPath) => Promise.resolve(docs.get(fsPath)),
				list: () => Promise.resolve([...docs.values()]),
				upsert: (fsPath, doc) => {
					docs.set(fsPath, doc);
					return Promise.resolve();
				},
				create: (fsPath, content) => {
					const doc: DatabaseItem = { id: fsPath, fsPath, raw: content };
					docs.set(fsPath, doc);
					return Promise.resolve(doc);
				},
				delete: (fsPath) => {
					docs.delete(fsPath);
					return Promise.resolve();
				},
			},
			utils: {
				areEqual: () => Promise.resolve(false),
				isMatchingContent: () => Promise.resolve(false),
				pickReservedKeys: (d) => d,
				cleanDataKeys: (d) => d,
				ensureComarkBody: (d) => d,
				detectActives: () => [],
			},
			generate: {
				documentFromContent: (id, content) =>
					Promise.resolve({ id, fsPath: id, raw: content }),
				contentFromDocument: (doc) =>
					Promise.resolve(
						typeof doc["raw"] === "string" ? doc["raw"] : JSON.stringify(doc),
					),
			},
		},
		collection: {
			getByFsPath: () => undefined,
			list: () => [],
		},
		app: {
			getManifestId: () => Promise.resolve("test"),
			requestRerender: () => {},
			navigateTo: () => {},
			getCurrentRoute: () => ({ path: "/", fullPath: "/" }),
			registerServiceWorker: () => {},
			unregisterServiceWorker: () => {},
		},
	};

	return { host, docs };
}

describe("DraftStore CRUD", () => {
	it("tracks created, renamed, and deleted documents and supports revert", async () => {
		const { host, docs } = createTestHost();
		const store = new DraftStore(host);

		await store.createDocument("blog/post.md", "# Post\n");
		expect(docs.has("blog/post.md")).toBe(true);
		expect(store.getStatuses().get("blog/post.md")).toBe("created");

		// Deleting a newly created file removes it from pending entirely
		await store.deleteDocument("blog/post.md");
		expect(docs.has("blog/post.md")).toBe(false);
		expect(store.hasPendingChanges()).toBe(false);

		// Renaming an existing file marks old as deleted and new as created
		await store.renameDocument("index.md", "home.md");
		expect(docs.has("index.md")).toBe(false);
		expect(docs.has("home.md")).toBe(true);
		expect(store.getStatuses().get("index.md")).toBe("deleted");
		expect(store.getStatuses().get("home.md")).toBe("created");

		// Reverting all restores original file and removes created file
		await store.revertAll();
		expect(docs.has("index.md")).toBe(true);
		expect(docs.has("home.md")).toBe(false);
		expect(store.hasPendingChanges()).toBe(false);
	});
});
