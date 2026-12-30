import type { DatabaseItem, StudioHost } from "@/host";
import type { DraftStatus } from "@/tree";

export interface DraftEntry {
	fsPath: string;
	status: DraftStatus;
	originalContent?: string;
	currentContent?: string;
	document?: DatabaseItem;
}

export class DraftStore {
	private readonly host: StudioHost;
	private readonly entries = new Map<string, DraftEntry>();
	private readonly listeners = new Set<() => void>();

	constructor(host: StudioHost) {
		this.host = host;
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}

	private notify(): void {
		for (const listener of this.listeners) {
			listener();
		}
	}

	getStatuses(): Map<string, DraftStatus> {
		const map = new Map<string, DraftStatus>();
		for (const [fsPath, entry] of this.entries) {
			map.set(fsPath, entry.status);
		}
		return map;
	}

	listPending(): DraftEntry[] {
		return [...this.entries.values()];
	}

	hasPendingChanges(): boolean {
		return this.entries.size > 0;
	}

	async updateDocument(fsPath: string, nextDoc: DatabaseItem): Promise<void> {
		const existing = this.entries.get(fsPath);
		let originalContent = existing?.originalContent;

		if (!existing) {
			const originalDoc = await this.host.document.db.get(fsPath);
			originalContent = originalDoc
				? ((await this.host.document.generate.contentFromDocument(
						originalDoc,
					)) ?? undefined)
				: undefined;
		}

		await this.host.document.db.upsert(fsPath, nextDoc);
		const currentContent =
			(await this.host.document.generate.contentFromDocument(nextDoc)) ??
			undefined;

		if (originalContent !== undefined && currentContent === originalContent) {
			this.entries.delete(fsPath);
		} else {
			this.entries.set(fsPath, {
				fsPath,
				status: existing?.status === "created" ? "created" : "updated",
				originalContent,
				currentContent,
				document: nextDoc,
			});
		}

		await this.host.app.requestRerender();
		this.notify();
	}

	async createDocument(fsPath: string, content: string): Promise<DatabaseItem> {
		const created = await this.host.document.db.create(fsPath, content);
		const existing = this.entries.get(fsPath);

		if (existing?.status === "deleted") {
			if (
				existing.originalContent !== undefined &&
				content === existing.originalContent
			) {
				this.entries.delete(fsPath);
			} else {
				this.entries.set(fsPath, {
					fsPath,
					status: "updated",
					originalContent: existing.originalContent,
					currentContent: content,
					document: created,
				});
			}
		} else {
			this.entries.set(fsPath, {
				fsPath,
				status: "created",
				currentContent: content,
				document: created,
			});
		}

		await this.host.app.requestRerender();
		this.notify();
		return created;
	}

	async deleteDocument(fsPath: string): Promise<void> {
		const existing = this.entries.get(fsPath);
		let originalContent = existing?.originalContent;
		let document = existing?.document;

		if (!existing) {
			const originalDoc = await this.host.document.db.get(fsPath);
			document = originalDoc;
			originalContent = originalDoc
				? ((await this.host.document.generate.contentFromDocument(
						originalDoc,
					)) ?? undefined)
				: undefined;
		}

		await this.host.document.db.delete(fsPath);

		if (existing?.status === "created") {
			this.entries.delete(fsPath);
		} else {
			this.entries.set(fsPath, {
				fsPath,
				status: "deleted",
				originalContent,
				document,
			});
		}

		await this.host.app.requestRerender();
		this.notify();
	}

	async renameDocument(
		oldFsPath: string,
		newFsPath: string,
	): Promise<DatabaseItem | undefined> {
		const normalizedNew = newFsPath.trim().replaceAll(/^\/+|\/+$/gu, "");
		if (!normalizedNew || normalizedNew === oldFsPath) {
			return undefined;
		}
		const currentDoc = await this.host.document.db.get(oldFsPath);
		const content = currentDoc
			? ((await this.host.document.generate.contentFromDocument(currentDoc)) ??
				"")
			: "";
		const created = await this.createDocument(normalizedNew, content);
		await this.deleteDocument(oldFsPath);
		return created;
	}

	async revertDocument(fsPath: string): Promise<void> {
		const entry = this.entries.get(fsPath);
		if (!entry) {
			return;
		}
		if (entry.status === "created") {
			await this.host.document.db.delete(fsPath);
		} else if (entry.status === "deleted") {
			if (entry.originalContent !== undefined) {
				await this.host.document.db.create(fsPath, entry.originalContent);
			}
		} else if (entry.originalContent !== undefined) {
			const current = await this.host.document.db.get(fsPath);
			const id = current?.id ?? entry.document?.id;
			if (id) {
				const restored = await this.host.document.generate.documentFromContent(
					id,
					entry.originalContent,
				);
				if (restored) {
					await this.host.document.db.upsert(fsPath, restored);
				}
			}
		}
		this.entries.delete(fsPath);
		await this.host.app.requestRerender();
		this.notify();
	}

	async revertAll(): Promise<void> {
		const paths = [...this.entries.keys()];
		for (const fsPath of paths) {
			await this.revertDocument(fsPath);
		}
	}

	clearPending(): void {
		this.entries.clear();
		this.notify();
	}
}
