import {
	autoUpdate,
	computePosition,
	flip,
	offset,
	shift,
} from "@floating-ui/dom";
import {
	comarkChildrenToProseMirrorDoc,
	comarkSchema,
	deleteComarkBlock,
	domToComarkChildren,
	getNodeChildren,
	isMarkActive,
	resolveBlockFromTarget,
	updateComarkBlockFromProseMirror,
	type ComarkMarkName,
	type ComarkTree,
	type DraftStore,
	type StudioHost,
} from "@nexed/core";
import { baseKeymap, toggleMark } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { EditorState } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { onUnmounted, ref, watch, type Ref } from "vue";

export interface ActiveBlockEdit {
	fsPath: string;
	contentId: string;
	index: number;
	element: HTMLElement;
	editorHost: HTMLElement;
}

export interface ActiveMarkStates {
	strong: boolean;
	em: boolean;
	code: boolean;
}

export interface ToolbarPosition {
	x: number;
	y: number;
}

export interface LiveWysiwygControls {
	activeEdit: Ref<ActiveBlockEdit | undefined>;
	activeMarks: Ref<ActiveMarkStates>;
	toolbarPosition: Ref<ToolbarPosition>;
	commitActiveEdit: () => Promise<void>;
	cancelActiveEdit: () => void;
	removeActiveBlock: () => Promise<void>;
	toggleFormat: (
		markName: Extract<ComarkMarkName, "strong" | "em" | "code">,
	) => void;
	undoEdit: () => void;
	redoEdit: () => void;
}

const WYSIWYG_STYLES = `
body[data-nexed-live-edit="true"] [data-content-id] > *:not(style):not(script):not([data-nexed-editing]) {
	outline: 1px dashed rgb(16 185 129 / 0.35);
	outline-offset: 2px;
	cursor: text;
}
@media (prefers-reduced-motion: no-preference) {
	body[data-nexed-live-edit="true"] [data-content-id] > *:not(style):not(script):not([data-nexed-editing]) {
		transition: outline-color 0.12s ease;
	}
}
body[data-nexed-live-edit="true"] [data-content-id] > *:not(style):not(script):not([data-nexed-editing]):hover {
	outline: 2px solid rgb(16 185 129 / 0.85);
}
[data-nexed-editing="true"] {
	outline: 2px solid #10b981;
	outline-offset: 3px;
	border-radius: 4px;
}
[data-nexed-editing="true"] .ProseMirror {
	outline: none;
	white-space: pre-wrap;
}
`;

let adoptedSheet: CSSStyleSheet | undefined;

function attachPageStyles(): void {
	if (
		typeof CSSStyleSheet !== "undefined" &&
		"adoptedStyleSheets" in document
	) {
		if (!adoptedSheet) {
			adoptedSheet = new CSSStyleSheet();
			adoptedSheet.replaceSync(WYSIWYG_STYLES);
		}
		if (!document.adoptedStyleSheets.includes(adoptedSheet)) {
			document.adoptedStyleSheets = [
				...document.adoptedStyleSheets,
				adoptedSheet,
			];
		}
	}
}

function detachPageStyles(): void {
	if (adoptedSheet && "adoptedStyleSheets" in document) {
		document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
			(sheet) => sheet !== adoptedSheet,
		);
	}
}

export function useLiveWysiwyg(
	host: StudioHost,
	draftStore: DraftStore,
	enabled: Ref<boolean>,
	toolbarRef: Readonly<Ref<HTMLElement | null>>,
	onSelectDocument: (fsPath: string) => void,
): LiveWysiwygControls {
	const activeEdit = ref<ActiveBlockEdit | undefined>();
	const activeMarks = ref<ActiveMarkStates>({
		strong: false,
		em: false,
		code: false,
	});
	const toolbarPosition = ref<ToolbarPosition>({ x: 8, y: 8 });

	let view: EditorView | undefined;
	let stopAutoUpdate: (() => void) | undefined;

	function syncActiveMarks(state: EditorState): void {
		activeMarks.value = {
			strong: isMarkActive(state, "strong"),
			em: isMarkActive(state, "em"),
			code: isMarkActive(state, "code"),
		};
	}

	function stopPositioning(): void {
		stopAutoUpdate?.();
		stopAutoUpdate = undefined;
	}

	function startPositioning(reference: HTMLElement): void {
		stopPositioning();
		const floating = toolbarRef.value;
		if (!floating) {
			const rect = reference.getBoundingClientRect();
			toolbarPosition.value = {
				x: Math.max(8, rect.left),
				y: Math.max(8, rect.top - 44),
			};
			return;
		}
		async function updatePosition(): Promise<void> {
			if (!floating) {
				return;
			}
			const { x, y } = await computePosition(reference, floating, {
				placement: "top-start",
				strategy: "fixed",
				middleware: [offset(8), flip(), shift({ padding: 8 })],
			});
			toolbarPosition.value = { x, y };
		}
		stopAutoUpdate = autoUpdate(reference, floating, () => {
			updatePosition().catch(() => {});
		});
	}

	function teardownEditor(): void {
		stopPositioning();
		const current = activeEdit.value;
		if (view) {
			view.destroy();
			view = undefined;
		}
		if (current) {
			current.editorHost.remove();
			current.element.hidden = false;
		}
		activeEdit.value = undefined;
		activeMarks.value = { strong: false, em: false, code: false };
	}

	async function commitActiveEdit(): Promise<void> {
		const current = activeEdit.value;
		const pmDoc = view?.state.doc;
		if (!current || !pmDoc) {
			teardownEditor();
			return;
		}
		const { fsPath, index } = current;
		teardownEditor();

		const doc = await host.document.db.get(fsPath);
		if (!doc?.body || !("nodes" in doc.body)) {
			return;
		}
		const nextBody = updateComarkBlockFromProseMirror(
			doc.body as ComarkTree,
			index,
			pmDoc,
		);
		await draftStore.updateDocument(fsPath, { ...doc, body: nextBody });
	}

	function cancelActiveEdit(): void {
		teardownEditor();
	}

	async function removeActiveBlock(): Promise<void> {
		const current = activeEdit.value;
		if (!current) {
			return;
		}
		const { fsPath, index } = current;
		teardownEditor();

		const doc = await host.document.db.get(fsPath);
		if (!doc?.body || !("nodes" in doc.body)) {
			return;
		}
		const nextBody = deleteComarkBlock(doc.body as ComarkTree, index);
		await draftStore.updateDocument(fsPath, { ...doc, body: nextBody });
	}

	function toggleFormat(
		markName: Extract<ComarkMarkName, "strong" | "em" | "code">,
	): void {
		const markType = comarkSchema.marks[markName];
		if (!view || !markType) {
			return;
		}
		toggleMark(markType)(view.state, view.dispatch);
		view.focus();
	}

	function undoEdit(): void {
		if (!view) {
			return;
		}
		undo(view.state, view.dispatch);
		view.focus();
	}

	function redoEdit(): void {
		if (!view) {
			return;
		}
		redo(view.state, view.dispatch);
		view.focus();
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
		if (target.closest("nuxt-studio")) {
			return;
		}
		if (activeEdit.value?.editorHost.contains(target)) {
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

		const dbDoc = await host.document.db.get(fsPath);
		const comarkTree =
			dbDoc?.body && "nodes" in dbDoc.body
				? (dbDoc.body as ComarkTree)
				: undefined;
		const comarkNode = comarkTree?.nodes[resolved.index];
		const initialChildren = comarkNode
			? getNodeChildren(comarkNode)
			: domToComarkChildren(resolved.blockElement);

		event.preventDefault();
		onSelectDocument(fsPath);

		const editorHost = document.createElement(
			resolved.blockElement.tagName.toLowerCase(),
		);
		editorHost.className = resolved.blockElement.className;
		editorHost.setAttribute("data-nexed-editing", "true");
		resolved.blockElement.after(editorHost);
		resolved.blockElement.hidden = true;

		const strongMark = comarkSchema.marks["strong"];
		const emMark = comarkSchema.marks["em"];
		const codeMark = comarkSchema.marks["code"];

		const state = EditorState.create({
			doc: comarkChildrenToProseMirrorDoc(initialChildren),
			plugins: [
				history(),
				keymap({
					"Mod-z": undo,
					"Mod-y": redo,
					"Shift-Mod-z": redo,
					...(strongMark ? { "Mod-b": toggleMark(strongMark) } : {}),
					...(emMark ? { "Mod-i": toggleMark(emMark) } : {}),
					...(codeMark ? { "Mod-e": toggleMark(codeMark) } : {}),
					"Escape": () => {
						commitActiveEdit().catch(() => {});
						return true;
					},
				}),
				keymap(baseKeymap),
			],
		});

		view = new EditorView(editorHost, {
			state,
			dispatchTransaction(transaction) {
				if (!view) {
					return;
				}
				const nextState = view.state.apply(transaction);
				view.updateState(nextState);
				syncActiveMarks(nextState);
			},
		});

		syncActiveMarks(state);
		activeEdit.value = {
			fsPath,
			contentId,
			index: resolved.index,
			element: resolved.blockElement,
			editorHost,
		};
		view.focus();
		startPositioning(editorHost);
	}

	function onDocumentClick(event: MouseEvent): void {
		handleClick(event).catch(() => {});
	}

	watch(toolbarRef, () => {
		if (activeEdit.value) {
			startPositioning(activeEdit.value.editorHost);
		}
	});

	watch(
		enabled,
		(isEnabled) => {
			if (isEnabled) {
				document.body.setAttribute("data-nexed-live-edit", "true");
				attachPageStyles();
				document.addEventListener("click", onDocumentClick, true);
			} else {
				commitActiveEdit().catch(() => {});
				document.body.removeAttribute("data-nexed-live-edit");
				detachPageStyles();
				document.removeEventListener("click", onDocumentClick, true);
			}
		},
		{ immediate: true },
	);

	onUnmounted(() => {
		teardownEditor();
		document.body.removeAttribute("data-nexed-live-edit");
		detachPageStyles();
		document.removeEventListener("click", onDocumentClick, true);
	});

	return {
		activeEdit,
		activeMarks,
		toolbarPosition,
		commitActiveEdit,
		cancelActiveEdit,
		removeActiveBlock,
		toggleFormat,
		undoEdit,
		redoEdit,
	};
}
