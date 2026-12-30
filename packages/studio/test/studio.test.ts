import type { DatabaseItem, MediaItem, StudioHost } from "@nexed/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { nextTick } from "vue";

import "@/index";

function createMockHost(): {
	host: StudioHost;
	triggerMounted: () => void;
	upserts: { fsPath: string; doc: DatabaseItem }[];
	expandSidebar: ReturnType<typeof vi.fn>;
} {
	let onMountedCb: (() => void) | undefined;
	const docs = new Map<string, DatabaseItem>([
		[
			"index.md",
			{
				id: "home:index.md",
				fsPath: "index.md",
				path: "/",
				title: "Welcome",
				description: "Initial description",
				body: { nodes: [["p", {}, "Hello world"]] },
			},
		],
	]);
	const medias = new Map<string, MediaItem>([
		[
			"images/hero.png",
			{
				id: "images/hero.png",
				fsPath: "images/hero.png",
				path: "/images/hero.png",
				extension: "png",
			},
		],
	]);
	const upserts: { fsPath: string; doc: DatabaseItem }[] = [];
	const expandSidebar = vi.fn();

	const host: StudioHost = {
		meta: { dev: false, defaultLocale: "en" },
		on: {
			routeChange: () => {},
			mounted: (fn) => {
				onMountedCb = fn;
			},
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
			expandSidebar,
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
					upserts.push({ fsPath, doc });
					return Promise.resolve();
				},
				create: (fsPath) => {
					const doc: DatabaseItem = { id: fsPath, fsPath };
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
				detectActives: () => [{ fsPath: "index.md", title: "Welcome" }],
			},
			generate: {
				documentFromContent: (id) => Promise.resolve({ id }),
				contentFromDocument: (doc) => Promise.resolve(JSON.stringify(doc)),
			},
		},
		media: {
			get: (fsPath) => Promise.resolve(medias.get(fsPath)),
			list: () => Promise.resolve([...medias.values()]),
			upsert: (fsPath, media) => {
				medias.set(fsPath, media);
				return Promise.resolve();
			},
			delete: (fsPath) => {
				medias.delete(fsPath);
				return Promise.resolve();
			},
		},
		collection: {
			getByFsPath: () => ({
				name: "home",
				type: "page",
				source: [{ include: "index.md" }],
				schema: {
					$ref: "#/definitions/home",
					definitions: {
						home: {
							type: "object",
							properties: {
								title: {
									type: "string",
									$content: { editor: { label: "Title" } },
								},
								description: {
									type: "string",
									$content: {
										editor: { input: "textarea", label: "Description" },
									},
								},
								cover: {
									type: "string",
									$content: {
										editor: { input: "media", label: "Cover" },
									},
								},
							},
							required: ["title"],
						},
					},
				},
			}),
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

	return {
		host,
		triggerMounted: () => onMountedCb?.(),
		upserts,
		expandSidebar,
	};
}

describe("<nuxt-studio> custom element", () => {
	afterEach(() => {
		document.body.innerHTML = "";
		delete globalThis.useStudioHost;
	});

	it("registers <nuxt-studio>, expands sidebar, and renders schema fields", async () => {
		const { host, triggerMounted, expandSidebar } = createMockHost();
		globalThis.useStudioHost = () => host;

		expect(customElements.get("nuxt-studio")).toBeDefined();

		const el = document.createElement("nuxt-studio");
		document.body.append(el);
		await nextTick();

		triggerMounted();
		await new Promise((resolve) => setTimeout(resolve, 10));
		await nextTick();

		const fab = el.shadowRoot?.querySelector<HTMLButtonElement>(".nx-fab");
		expect(fab).not.toBeNull();
		fab?.click();
		await nextTick();

		expect(expandSidebar).toHaveBeenCalledTimes(1);
		const inputs = el.shadowRoot?.querySelectorAll("input, textarea");
		expect(inputs?.length).toBeGreaterThanOrEqual(2);
	});

	it("opens Shadow DOM media picker modal and selects media from host.media", async () => {
		const { host, triggerMounted, upserts } = createMockHost();
		globalThis.useStudioHost = () => host;

		const el = document.createElement("nuxt-studio");
		document.body.append(el);
		await nextTick();

		triggerMounted();
		await new Promise((resolve) => setTimeout(resolve, 10));
		await nextTick();

		el.shadowRoot?.querySelector<HTMLButtonElement>(".nx-fab")?.click();
		await nextTick();

		const browseBtn = [
			...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>("button") ?? []),
		].find((btn) => btn.textContent.trim() === "Browse");
		expect(browseBtn).toBeDefined();
		browseBtn?.click();
		await new Promise((resolve) => setTimeout(resolve, 20));
		await nextTick();

		const mediaBtn =
			el.shadowRoot?.querySelector<HTMLButtonElement>(".nx-media-select");
		expect(mediaBtn).not.toBeNull();
		expect(mediaBtn?.textContent).toContain("images/hero.png");
		mediaBtn?.click();

		await new Promise((resolve) => setTimeout(resolve, 240));
		await nextTick();

		expect(upserts.at(-1)?.doc["cover"]).toBe("/images/hero.png");
	});
});
