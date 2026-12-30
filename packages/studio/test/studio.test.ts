import type { DatabaseItem, StudioHost } from "@nexed/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { nextTick } from "vue";

function createMockHost(options?: { dev?: boolean }): {
	host: StudioHost;
	triggerMounted: () => void;
	upserts: { fsPath: string; doc: DatabaseItem }[];
	expandSidebar: ReturnType<typeof vi.fn>;
	requestRerender: ReturnType<typeof vi.fn>;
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
	const upserts: { fsPath: string; doc: DatabaseItem }[] = [];
	const expandSidebar = vi.fn();
	const requestRerender = vi.fn();

	const host: StudioHost = {
		meta: { dev: options?.dev ?? false, defaultLocale: "en" },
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
			requestRerender,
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
		requestRerender,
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

		await import("@/index");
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

	it("surfaces dev-mode save status on sidebar field and live ProseMirror edits", async () => {
		const { host, triggerMounted, upserts, requestRerender } = createMockHost({
			dev: true,
		});
		globalThis.useStudioHost = () => host;

		await import("@/index");

		const content = document.createElement("div");
		content.setAttribute("data-content-id", "home:index.md");
		const paragraph = document.createElement("p");
		paragraph.textContent = "Hello world";
		content.append(paragraph);
		document.body.append(content);

		const el = document.createElement("nuxt-studio");
		document.body.append(el);
		await nextTick();

		triggerMounted();
		await new Promise((resolve) => setTimeout(resolve, 10));
		await nextTick();

		el.shadowRoot?.querySelector<HTMLButtonElement>(".nx-fab")?.click();
		await nextTick();

		const devStatus =
			el.shadowRoot?.querySelector<HTMLElement>(".nx-dev-status");
		expect(devStatus?.textContent).toContain("Local dev");

		const titleInput =
			el.shadowRoot?.querySelector<HTMLInputElement>('input[type="text"]');
		expect(titleInput).not.toBeNull();
		if (titleInput) {
			titleInput.value = "Updated Title";
			titleInput.dispatchEvent(new Event("input", { bubbles: true }));
		}

		await new Promise((resolve) => setTimeout(resolve, 240));
		await nextTick();

		expect(upserts.length).toBe(1);
		expect(upserts[0]?.doc.title).toBe("Updated Title");
		expect(requestRerender).toHaveBeenCalledTimes(1);
		expect(devStatus?.dataset["state"]).toBe("saved");
		expect(devStatus?.textContent).toContain("Saved index.md to disk");
		expect(el.shadowRoot?.querySelector(".nx-pill")).toBeNull();

		// Enable Live Edit, click block, and commit ProseMirror edit
		const liveEditBtn = [
			...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>("button") ?? []),
		].find((btn) => btn.textContent.includes("Live Edit"));
		expect(liveEditBtn).toBeDefined();
		liveEditBtn?.click();
		await nextTick();

		paragraph.click();
		await new Promise((resolve) => setTimeout(resolve, 20));
		await nextTick();

		const doneBtn = [
			...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>("button") ?? []),
		].find((btn) => btn.textContent.trim() === "Done");
		expect(doneBtn).toBeDefined();
		doneBtn?.click();
		await new Promise((resolve) => setTimeout(resolve, 20));
		await nextTick();

		expect(upserts.length).toBe(2);
		expect(requestRerender).toHaveBeenCalledTimes(2);
		expect(devStatus?.dataset["state"]).toBe("saved");
	});
});
