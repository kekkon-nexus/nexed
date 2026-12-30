import type { DatabaseItem, StudioHost } from "@/host";
import type { DraftStatus } from "@/tree";

export interface DraftEntry {
	fsPath: string;
	status: DraftStatus;
	originalContent?: string;
	currentContent?: string;
	document?: DatabaseItem;
}

export type DraftSaveState = "idle" | "saving" | "saved" | "error";

export interface DraftSaveStatus {
	state: DraftSaveState;
	fsPath?: string;
	savedAt?: number;
	error?: string;
}

export class DraftStore {
	private readonly host: StudioHost;
	private readonly entries = new Map<string, DraftEntry>();
	private readonly listeners = new Set<() => void>();
	private saveStatus: DraftSaveStatus = { state: "idle" };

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

	getSaveStatus(): DraftSaveStatus {
		return this.saveStatus;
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

		this.saveStatus = { state: "saving", fsPath };
		this.notify();

		try {
			if (!this.host.meta.dev && !existing) {
				const originalDoc = await this.host.document.db.get(fsPath);
				originalContent = originalDoc
					? ((await this.host.document.generate.contentFromDocument(
							originalDoc,
						)) ?? undefined)
					: undefined;
			}

			await this.host.document.db.upsert(fsPath, nextDoc);

			if (!this.host.meta.dev) {
				const currentContent =
					(await this.host.document.generate.contentFromDocument(nextDoc)) ??
					undefined;

				if (
					originalContent !== undefined &&
					currentContent === originalContent
				) {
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
			}

			await this.host.app.requestRerender();
			this.saveStatus = { state: "saved", fsPath, savedAt: Date.now() };
			this.notify();
		} catch (error) {
			this.saveStatus = {
				state: "error",
				fsPath,
				error: error instanceof Error ? error.message : String(error),
			};
			this.notify();
			throw error;
		}
	}

	async revertDocument(fsPath: string): Promise<void> {
		const entry = this.entries.get(fsPath);
		if (!entry) {
			return;
		}
		if (entry.status === "created") {
			await this.host.document.db.delete(fsPath);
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
