import {
	deleteComarkBlock,
	resolveBlockFromTarget,
	updateComarkBlock,
	type ComarkTree,
	type DraftStore,
	type StudioHost,
} from "@nexed/core";
import { onUnmounted, ref, watch, type Ref } from "vue";

export interface ActiveBlockEdit {
	fsPath: string;
	contentId: string;
	index: number;
	element: HTMLElement;
	rect: { top: number; left: number; width: number };
}

const STYLE_ATTR = "data-nexed-wysiwyg";

const WYSIWYG_STYLES = `
body[data-nexed-live-edit="true"] [data-content-id] > *:not(style):not(script) {
	outline: 1px dashed rgba(16, 185, 129, 0.35);
	outline-offset: 2px;
	cursor: text;
	transition: outline-color 0.12s ease;
}
body[data-nexed-live-edit="true"] [data-content-id] > *:not(style):not(script):hover {
	outline: 2px solid rgba(16, 185, 129, 0.85);
}
[data-nexed-editing="true"] {
	outline: 2px solid #10b981 !important;
	outline-offset: 3px;
	border-radius: 4px;
}
`;

function ensureStyleElement(): void {
	if (document.querySelector(`style[${STYLE_ATTR}]`)) {
		return;
	}
	const style = document.createElement("style");
	style.setAttribute(STYLE_ATTR, "");
	style.textContent = WYSIWYG_STYLES;
	document.head.append(style);
}

function removeStyleElement(): void {
	document.querySelector(`style[${STYLE_ATTR}]`)?.remove();
}

export interface LiveWysiwygControls {
	activeEdit: Ref<ActiveBlockEdit | undefined>;
	commitActiveEdit: () => Promise<void>;
	removeActiveBlock: () => Promise<void>;
	wrapSelection: (tagName: "strong" | "em" | "code") => void;
}

export function useLiveWysiwyg(
	host: StudioHost,
	draftStore: DraftStore,
	enabled: Ref<boolean>,
	onSelectDocument: (fsPath: string) => void,
): LiveWysiwygControls {
	const activeEdit = ref<ActiveBlockEdit | undefined>();

	function updateRect(): void {
		const current = activeEdit.value;
		if (!current) {
			return;
		}
		const r = current.element.getBoundingClientRect();
		current.rect = { top: r.top, left: r.left, width: r.width };
	}

	async function commitActiveEdit(): Promise<void> {
		const current = activeEdit.value;
		if (!current) {
			return;
		}
		const { fsPath, index, element } = current;
		element.removeAttribute("contenteditable");
		element.removeAttribute("data-nexed-editing");
		activeEdit.value = undefined;

		const doc = await host.document.db.get(fsPath);
		if (!doc?.body || !("nodes" in doc.body)) {
			return;
		}
		const nextBody = updateComarkBlock(doc.body as ComarkTree, index, element);
		await draftStore.updateDocument(fsPath, { ...doc, body: nextBody });
	}

	async function removeActiveBlock(): Promise<void> {
		const current = activeEdit.value;
		if (!current) {
			return;
		}
		const { fsPath, index, element } = current;
		element.removeAttribute("contenteditable");
		element.removeAttribute("data-nexed-editing");
		activeEdit.value = undefined;

		const doc = await host.document.db.get(fsPath);
		if (!doc?.body || !("nodes" in doc.body)) {
			return;
		}
		const nextBody = deleteComarkBlock(doc.body as ComarkTree, index);
		await draftStore.updateDocument(fsPath, { ...doc, body: nextBody });
	}

	function wrapSelection(tagName: "strong" | "em" | "code"): void {
		const selection = globalThis.getSelection();
		if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
			return;
		}
		const range = selection.getRangeAt(0);
		const current = activeEdit.value;
		if (!current || !current.element.contains(range.commonAncestorContainer)) {
			return;
		}
		const wrapper = document.createElement(tagName);
		try {
			range.surroundContents(wrapper);
		} catch {
			const fragment = range.extractContents();
			wrapper.append(fragment);
			range.insertNode(wrapper);
		}
		selection.removeAllRanges();
		const nextRange = document.createRange();
		nextRange.selectNodeContents(wrapper);
		selection.addRange(nextRange);
	}

	async function resolveFsPathByContentId(
		contentId: string,
	): Promise<string | undefined> {
		const docs = await host.document.db.list();
		const match = docs.find((d) => d.id === contentId);
		return match?.fsPath;
	}

	async function handleClick(event: MouseEvent): Promise<void> {
		if (!enabled.value) {
			return;
		}
		const target = event.target;
		if (!(target instanceof Element)) {
			return;
		}
		// Ignore clicks inside the <nuxt-studio> custom element itself
		if (target.closest("nuxt-studio")) {
			return;
		}

		const container = target.closest<HTMLElement>("[data-content-id]");
		if (!container) {
			if (activeEdit.value) {
				await commitActiveEdit();
			}
			return;
		}

		const resolved = resolveBlockFromTarget(container, target);
		if (!resolved) {
			return;
		}
		if (activeEdit.value?.element === resolved.blockElement) {
			return;
		}

		if (activeEdit.value) {
			await commitActiveEdit();
		}

		const contentId = container.getAttribute("data-content-id");
		if (!contentId) {
			return;
		}
		const fsPath = await resolveFsPathByContentId(contentId);
		if (!fsPath) {
			return;
		}

		event.preventDefault();
		onSelectDocument(fsPath);

		resolved.blockElement.setAttribute("contenteditable", "true");
		resolved.blockElement.setAttribute("data-nexed-editing", "true");
		resolved.blockElement.focus();

		const r = resolved.blockElement.getBoundingClientRect();
		activeEdit.value = {
			fsPath,
			contentId,
			index: resolved.index,
			element: resolved.blockElement,
			rect: { top: r.top, left: r.left, width: r.width },
		};
	}

	function onDocumentClick(event: MouseEvent): void {
		handleClick(event).catch(() => {});
	}

	function handleKeydown(event: KeyboardEvent): void {
		if (!activeEdit.value) {
			return;
		}
		if (event.key === "Escape") {
			event.preventDefault();
			commitActiveEdit().catch(() => {});
		}
	}

	watch(
		enabled,
		(isEnabled) => {
			if (isEnabled) {
				document.body.setAttribute("data-nexed-live-edit", "true");
				ensureStyleElement();
				document.addEventListener("click", onDocumentClick, true);
				document.addEventListener("keydown", handleKeydown);
				globalThis.addEventListener("scroll", updateRect, true);
				globalThis.addEventListener("resize", updateRect);
			} else {
				commitActiveEdit().catch(() => {});
				document.body.removeAttribute("data-nexed-live-edit");
				removeStyleElement();
				document.removeEventListener("click", onDocumentClick, true);
				document.removeEventListener("keydown", handleKeydown);
				globalThis.removeEventListener("scroll", updateRect, true);
				globalThis.removeEventListener("resize", updateRect);
			}
		},
		{ immediate: true },
	);

	onUnmounted(() => {
		commitActiveEdit().catch(() => {});
		document.body.removeAttribute("data-nexed-live-edit");
		removeStyleElement();
		document.removeEventListener("click", onDocumentClick, true);
		document.removeEventListener("keydown", handleKeydown);
		globalThis.removeEventListener("scroll", updateRect, true);
		globalThis.removeEventListener("resize", updateRect);
	});

	return {
		activeEdit,
		commitActiveEdit,
		removeActiveBlock,
		wrapSelection,
	};
}
