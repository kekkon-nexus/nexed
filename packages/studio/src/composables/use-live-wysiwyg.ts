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
	createLinkTransaction,
	deleteComarkBlock,
	domToComarkChildren,
	extractEditableChildren,
	getActiveLinkHref,
	getNodeTag,
	isEditableBlockTag,
	isEditableComarkBlock,
	isMarkActive,
	mergeComarkBlockWithPrevious,
	resolveBlockFromTarget,
	splitComarkBlockFromProseMirror,
	updateComarkBlockFromProseMirror,
	type ComarkMarkName,
	type ComarkTree,
	type DraftStore,
	type EditableBlockTag,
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
	tag: EditableBlockTag;
	element: HTMLElement;
	editorHost: HTMLElement;
}

export interface ActiveMarkStates {
	strong: boolean;
	em: boolean;
	code: boolean;
	link: boolean;
}

export interface ToolbarPosition {
	x: number;
	y: number;
}

export interface LiveWysiwygControls {
	activeEdit: Ref<ActiveBlockEdit | undefined>;
	activeBlockTag: Ref<EditableBlockTag>;
	activeMarks: Ref<ActiveMarkStates>;
	activeLinkHref: Ref<string>;
	toolbarPosition: Ref<ToolbarPosition>;
	commitActiveEdit: () => Promise<void>;
	cancelActiveEdit: () => void;
	removeActiveBlock: () => Promise<void>;
	setBlockTag: (tag: EditableBlockTag) => void;
	setLink: (href: string) => boolean;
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
	const activeBlockTag = ref<EditableBlockTag>("p");
	const activeMarks = ref<ActiveMarkStates>({
		strong: false,
		em: false,
		code: false,
		link: false,
	});
	const activeLinkHref = ref("");
	const toolbarPosition = ref<ToolbarPosition>({ x: 8, y: 8 });

	let view: EditorView | undefined;
	let stopAutoUpdate: (() => void) | undefined;

	function syncActiveMarks(state: EditorState): void {
		activeMarks.value = {
			strong: isMarkActive(state, "strong"),
			em: isMarkActive(state, "em"),
			code: isMarkActive(state, "code"),
			link: isMarkActive(state, "link"),
		};
		activeLinkHref.value = getActiveLinkHref(state);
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
		activeBlockTag.value = "p";
		activeMarks.value = {
			strong: false,
			em: false,
			code: false,
			link: false,
		};
		activeLinkHref.value = "";
	}

	async function commitActiveEdit(): Promise<void> {
		const current = activeEdit.value;
		const pmDoc = view?.state.doc;
		if (!current || !pmDoc) {
			teardownEditor();
			return;
		}
		const { fsPath, index } = current;
		const nextTag = activeBlockTag.value;
		teardownEditor();

		const doc = await host.document.db.get(fsPath);
		if (!doc?.body || !("nodes" in doc.body)) {
			return;
		}
		const nextBody = updateComarkBlockFromProseMirror(
			doc.body as ComarkTree,
			index,
			pmDoc,
			nextTag,
		);
		await draftStore.updateDocument(fsPath, { ...doc, body: nextBody });
	}

	async function splitActiveBlock(): Promise<void> {
		const current = activeEdit.value;
		const state = view?.state;
		if (!current || !state) {
			return;
		}
		const { fsPath, index } = current;
		const currentTag = activeBlockTag.value;
		teardownEditor();

		const doc = await host.document.db.get(fsPath);
		if (!doc?.body || !("nodes" in doc.body)) {
			return;
		}
		const nextBody = splitComarkBlockFromProseMirror(
			doc.body as ComarkTree,
			index,
			state,
			currentTag,
		);
		await draftStore.updateDocument(fsPath, { ...doc, body: nextBody });
	}

	async function mergeActiveBlockWithPrevious(): Promise<void> {
		const current = activeEdit.value;
		const pmDoc = view?.state.doc;
		if (!current || !pmDoc) {
			return;
		}
		const { fsPath, index } = current;
		const doc = await host.document.db.get(fsPath);
		if (!doc?.body || !("nodes" in doc.body)) {
			return;
		}
		const nextBody = mergeComarkBlockWithPrevious(
			doc.body as ComarkTree,
			index,
			pmDoc,
		);
		if (!nextBody) {
			return;
		}
		teardownEditor();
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

	function setBlockTag(tag: EditableBlockTag): void {
		activeBlockTag.value = tag;
		if (activeEdit.value) {
			activeEdit.value = { ...activeEdit.value, tag };
		}
	}

	function setLink(href: string): boolean {
		if (!view) {
			return false;
		}
		const tr = createLinkTransaction(view.state, href);
		if (!tr) {
			return false;
		}
		view.dispatch(tr);
		view.focus();
		return true;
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

		// Never mount ProseMirror over custom MDC / Comark component blocks.
		if (comarkNode && !isEditableComarkBlock(comarkNode)) {
			return;
		}

		const rawTag = comarkNode
			? getNodeTag(comarkNode)
			: resolved.blockElement.tagName.toLowerCase();
		const blockTag: EditableBlockTag = isEditableBlockTag(rawTag)
			? rawTag
			: "p";

		const initialChildren = comarkNode
			? extractEditableChildren(comarkNode)
			: domToComarkChildren(resolved.blockElement);

		event.preventDefault();
		onSelectDocument(fsPath);

		const editorHost = document.createElement(
			blockTag === "ul" || blockTag === "ol" ? "div" : blockTag,
		);
		editorHost.className = resolved.blockElement.className;
		editorHost.setAttribute("data-nexed-editing", "true");
		resolved.blockElement.after(editorHost);
		resolved.blockElement.hidden = true;

		const strongMark = comarkSchema.marks["strong"];
		const emMark = comarkSchema.marks["em"];
		const codeMark = comarkSchema.marks["code"];
		const hardBreak = comarkSchema.nodes["hard_break"];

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
					"Shift-Enter": (pmState, dispatch) => {
						if (!hardBreak || !dispatch) {
							return false;
						}
						dispatch(
							pmState.tr
								.replaceSelectionWith(hardBreak.create())
								.scrollIntoView(),
						);
						return true;
					},
					"Enter": (pmState, dispatch) => {
						if (
							activeBlockTag.value === "ul" ||
							activeBlockTag.value === "ol"
						) {
							if (!hardBreak || !dispatch) {
								return false;
							}
							dispatch(
								pmState.tr
									.replaceSelectionWith(hardBreak.create())
									.scrollIntoView(),
							);
							return true;
						}
						splitActiveBlock().catch(() => {});
						return true;
					},
					"Backspace": (pmState) => {
						if (
							pmState.selection.empty &&
							pmState.selection.from === 0 &&
							(activeEdit.value?.index ?? 0) > 0
						) {
							mergeActiveBlockWithPrevious().catch(() => {});
							return true;
						}
						return false;
					},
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
		activeBlockTag.value = blockTag;
		activeEdit.value = {
			fsPath,
			contentId,
			index: resolved.index,
			tag: blockTag,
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
		activeBlockTag,
		activeMarks,
		activeLinkHref,
		toolbarPosition,
		commitActiveEdit,
		cancelActiveEdit,
		removeActiveBlock,
		setBlockTag,
		setLink,
		toggleFormat,
		undoEdit,
		redoEdit,
	};
}
