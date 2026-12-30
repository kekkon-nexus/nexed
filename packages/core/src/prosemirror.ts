import { Schema, type Mark, type Node as PMNode } from "prosemirror-model";
import type { EditorState, Transaction } from "prosemirror-state";

import {
	getNodeChildren,
	getNodeProps,
	getNodeTag,
	isComarkElement,
} from "@/comark";
import type { ComarkChild, ComarkElement, ComarkTree } from "@/host";

export type ComarkMarkName = "strong" | "em" | "code" | "del" | "link";

export type EditableBlockTag =
	| "p"
	| "h1"
	| "h2"
	| "h3"
	| "h4"
	| "h5"
	| "h6"
	| "ul"
	| "ol"
	| "blockquote";

const EDITABLE_BLOCK_TAGS = new Set<string>([
	"p",
	"h1",
	"h2",
	"h3",
	"h4",
	"h5",
	"h6",
	"ul",
	"ol",
	"blockquote",
]);

const INLINE_SAFE_TAGS = new Set<string>([
	"strong",
	"b",
	"em",
	"i",
	"code",
	"del",
	"s",
	"a",
	"br",
	"span",
]);

function hasOnlySafeInlineChildren(children: ComarkChild[]): boolean {
	for (const child of children) {
		if (typeof child === "string") {
			continue;
		}
		if (!INLINE_SAFE_TAGS.has(getNodeTag(child))) {
			return false;
		}
		if (!hasOnlySafeInlineChildren(getNodeChildren(child))) {
			return false;
		}
	}
	return true;
}

export function isEditableBlockTag(tag: string): tag is EditableBlockTag {
	return EDITABLE_BLOCK_TAGS.has(tag);
}

// Returns false for custom MDC / Comark components (e.g. `::callout`, `hero-section`)
// or structural blocks containing nested custom components, so live editing never breaks them.
export function isEditableComarkBlock(node: ComarkElement): boolean {
	const tag = getNodeTag(node);
	if (!isEditableBlockTag(tag)) {
		return false;
	}
	const children = getNodeChildren(node);
	if (tag === "ul" || tag === "ol") {
		return children.every(
			(child) =>
				isComarkElement(child) &&
				getNodeTag(child) === "li" &&
				hasOnlySafeInlineChildren(
					getNodeChildren(child).flatMap((liChild) =>
						isComarkElement(liChild) && getNodeTag(liChild) === "p"
							? getNodeChildren(liChild)
							: [liChild],
					),
				),
		);
	}
	if (tag === "blockquote") {
		return children.every((child) => {
			if (typeof child === "string") {
				return true;
			}
			if (getNodeTag(child) === "p") {
				return hasOnlySafeInlineChildren(getNodeChildren(child));
			}
			return INLINE_SAFE_TAGS.has(getNodeTag(child));
		});
	}
	return hasOnlySafeInlineChildren(children);
}

export function extractEditableChildren(node: ComarkElement): ComarkChild[] {
	const tag = getNodeTag(node);
	const children = getNodeChildren(node);

	if (tag === "ul" || tag === "ol") {
		const out: ComarkChild[] = [];
		let first = true;
		for (const child of children) {
			if (!isComarkElement(child) || getNodeTag(child) !== "li") {
				continue;
			}
			if (!first) {
				out.push(["br", {}]);
			}
			first = false;
			for (const liChild of getNodeChildren(child)) {
				if (isComarkElement(liChild) && getNodeTag(liChild) === "p") {
					out.push(...getNodeChildren(liChild));
				} else {
					out.push(liChild);
				}
			}
		}
		return out;
	}

	if (tag === "blockquote") {
		const out: ComarkChild[] = [];
		let first = true;
		for (const child of children) {
			if (isComarkElement(child) && getNodeTag(child) === "p") {
				if (!first) {
					out.push(["br", {}]);
				}
				first = false;
				out.push(...getNodeChildren(child));
			} else {
				out.push(child);
				first = false;
			}
		}
		return out;
	}

	return children;
}

export const comarkSchema: Schema = new Schema({
	nodes: {
		doc: {
			content: "inline*",
		},
		text: {
			group: "inline",
		},
		hard_break: {
			inline: true,
			group: "inline",
			selectable: false,
			parseDOM: [{ tag: "br" }],
			toDOM: () => ["br"],
		},
	},
	marks: {
		strong: {
			parseDOM: [{ tag: "strong" }, { tag: "b" }],
			toDOM: () => ["strong", 0],
		},
		em: {
			parseDOM: [{ tag: "em" }, { tag: "i" }],
			toDOM: () => ["em", 0],
		},
		code: {
			parseDOM: [{ tag: "code" }],
			toDOM: () => ["code", 0],
		},
		del: {
			parseDOM: [{ tag: "del" }, { tag: "s" }],
			toDOM: () => ["del", 0],
		},
		link: {
			attrs: {
				href: { default: "" },
			},
			inclusive: false,
			parseDOM: [
				{
					tag: "a[href]",
					getAttrs: (dom) => ({
						href:
							dom instanceof HTMLElement
								? (dom.getAttribute("href") ?? "")
								: "",
					}),
				},
			],
			toDOM: (mark) => ["a", { href: String(mark.attrs["href"] ?? "") }, 0],
		},
	},
});

function comarkTagToMark(
	tag: string,
	props: Record<string, unknown>,
): Mark | undefined {
	if (tag === "strong" || tag === "b") {
		return comarkSchema.marks["strong"]?.create();
	}
	if (tag === "em" || tag === "i") {
		return comarkSchema.marks["em"]?.create();
	}
	if (tag === "code") {
		return comarkSchema.marks["code"]?.create();
	}
	if (tag === "del" || tag === "s") {
		return comarkSchema.marks["del"]?.create();
	}
	if (tag === "a") {
		const href = typeof props["href"] === "string" ? props["href"] : "";
		return comarkSchema.marks["link"]?.create({ href });
	}
	return undefined;
}

function collectProseMirrorNodes(
	children: ComarkChild[],
	activeMarks: readonly Mark[],
	out: PMNode[],
): void {
	for (const child of children) {
		if (typeof child === "string") {
			if (child.length > 0) {
				out.push(comarkSchema.text(child, activeMarks));
			}
			continue;
		}
		const tag = getNodeTag(child);
		if (tag === "br") {
			const hardBreak = comarkSchema.nodes["hard_break"]?.create();
			if (hardBreak) {
				out.push(hardBreak);
			}
			continue;
		}
		const mark = comarkTagToMark(tag, getNodeProps(child));
		const nextMarks = mark ? mark.addToSet(activeMarks) : activeMarks;
		collectProseMirrorNodes(getNodeChildren(child), nextMarks, out);
	}
}

export function comarkChildrenToProseMirrorDoc(
	children: ComarkChild[],
): PMNode {
	const nodes: PMNode[] = [];
	collectProseMirrorNodes(children, [], nodes);
	return comarkSchema.node("doc", undefined, nodes);
}

function wrapWithMarks(text: string, marks: readonly Mark[]): ComarkChild {
	let result: ComarkChild = text;
	for (let i = marks.length - 1; i >= 0; i -= 1) {
		const mark = marks[i];
		if (!mark) {
			continue;
		}
		if (mark.type.name === "link") {
			const href =
				typeof mark.attrs["href"] === "string" ? mark.attrs["href"] : "";
			result = ["a", href ? { href } : {}, result];
		} else {
			result = [mark.type.name, {}, result];
		}
	}
	return result;
}

export function proseMirrorDocToComarkChildren(doc: PMNode): ComarkChild[] {
	const children: ComarkChild[] = [];
	doc.forEach((node) => {
		if (node.isText && node.text) {
			children.push(wrapWithMarks(node.text, node.marks));
		} else if (node.type.name === "hard_break") {
			children.push(["br", {}]);
		}
	});
	return children;
}

function splitChildrenByBreak(children: ComarkChild[]): ComarkChild[][] {
	const lines: ComarkChild[][] = [[]];
	for (const child of children) {
		if (isComarkElement(child) && getNodeTag(child) === "br") {
			lines.push([]);
		} else {
			lines.at(-1)?.push(child);
		}
	}
	return lines;
}

export function buildComarkBlock(
	tag: EditableBlockTag,
	props: Record<string, unknown>,
	children: ComarkChild[],
): ComarkElement {
	if (tag === "ul" || tag === "ol") {
		const items = splitChildrenByBreak(children).map((line): ComarkElement => [
			"li",
			{},
			...line,
		]);
		return [tag, props, ...items];
	}
	if (tag === "blockquote") {
		return ["blockquote", props, ["p", {}, ...children]];
	}
	return [tag, props, ...children];
}

export function updateComarkBlockFromProseMirror(
	tree: ComarkTree,
	index: number,
	doc: PMNode,
	tagOverride?: EditableBlockTag,
): ComarkTree {
	const existing = tree.nodes[index];
	if (!existing) {
		return tree;
	}
	const rawTag = tagOverride ?? getNodeTag(existing);
	const props = { ...getNodeProps(existing) };
	const children = proseMirrorDocToComarkChildren(doc);
	const nextNode: ComarkElement = isEditableBlockTag(rawTag)
		? buildComarkBlock(rawTag, props, children)
		: [rawTag, props, ...children];
	const nextNodes = [...tree.nodes];
	nextNodes[index] = nextNode;
	return { ...tree, nodes: nextNodes };
}

export function splitComarkBlockFromProseMirror(
	tree: ComarkTree,
	index: number,
	state: EditorState,
	tagOverride?: EditableBlockTag,
): ComarkTree {
	const existing = tree.nodes[index];
	if (!existing || !isEditableComarkBlock(existing)) {
		return tree;
	}
	const { from, to } = state.selection;
	const beforeDoc = comarkSchema.node(
		"doc",
		undefined,
		state.doc.cut(0, from).content,
	);
	const afterDoc = comarkSchema.node(
		"doc",
		undefined,
		state.doc.cut(to, state.doc.content.size).content,
	);
	const tag = tagOverride ?? (getNodeTag(existing) as EditableBlockTag);
	const props = { ...getNodeProps(existing) };
	const firstBlock = buildComarkBlock(
		tag,
		props,
		proseMirrorDocToComarkChildren(beforeDoc),
	);
	const secondBlock: ComarkElement = [
		"p",
		{},
		...proseMirrorDocToComarkChildren(afterDoc),
	];

	const nextNodes = [...tree.nodes];
	nextNodes.splice(index, 1, firstBlock, secondBlock);
	return { ...tree, nodes: nextNodes };
}

export function mergeComarkBlockWithPrevious(
	tree: ComarkTree,
	index: number,
	doc: PMNode,
): ComarkTree | undefined {
	if (index <= 0 || index >= tree.nodes.length) {
		return undefined;
	}
	const previous = tree.nodes[index - 1];
	const current = tree.nodes[index];
	if (
		!previous ||
		!current ||
		!isEditableComarkBlock(previous) ||
		!isEditableComarkBlock(current)
	) {
		return undefined;
	}
	const prevTag = getNodeTag(previous) as EditableBlockTag;
	if (prevTag === "ul" || prevTag === "ol") {
		return undefined;
	}
	const mergedChildren: ComarkChild[] = [
		...extractEditableChildren(previous),
		...proseMirrorDocToComarkChildren(doc),
	];
	const mergedBlock = buildComarkBlock(
		prevTag,
		{ ...getNodeProps(previous) },
		mergedChildren,
	);
	const nextNodes = [...tree.nodes];
	nextNodes.splice(index - 1, 2, mergedBlock);
	return { ...tree, nodes: nextNodes };
}

export function isMarkActive(
	state: EditorState,
	markName: ComarkMarkName,
): boolean {
	const markType = comarkSchema.marks[markName];
	if (!markType) {
		return false;
	}
	const { from, $from, to, empty } = state.selection;
	if (empty) {
		return Boolean(markType.isInSet(state.storedMarks ?? $from.marks()));
	}
	return state.doc.rangeHasMark(from, to, markType);
}

export function getActiveLinkHref(state: EditorState): string {
	const markType = comarkSchema.marks["link"];
	if (!markType) {
		return "";
	}
	const { from, $from, to, empty } = state.selection;
	if (empty) {
		const mark = markType.isInSet(state.storedMarks ?? $from.marks());
		return typeof mark?.attrs["href"] === "string" ? mark.attrs["href"] : "";
	}
	let href = "";
	state.doc.nodesBetween(from, to, (node) => {
		const mark = markType.isInSet(node.marks);
		if (mark && typeof mark.attrs["href"] === "string" && !href) {
			href = mark.attrs["href"];
		}
	});
	return href;
}

export function sanitizeLinkHref(rawHref: string): string | undefined {
	const trimmed = rawHref.trim();
	if (!trimmed) {
		return "";
	}
	if (
		trimmed.startsWith("/") ||
		trimmed.startsWith("#") ||
		trimmed.startsWith("mailto:")
	) {
		return trimmed;
	}
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol === "https:" || parsed.protocol === "http:") {
			return parsed.href;
		}
	} catch {
		return undefined;
	}
	return undefined;
}

export function createLinkTransaction(
	state: EditorState,
	rawHref: string,
): Transaction | undefined {
	const markType = comarkSchema.marks["link"];
	if (!markType) {
		return undefined;
	}
	const safeHref = sanitizeLinkHref(rawHref);
	if (safeHref === undefined) {
		return undefined;
	}
	const { from, to, empty } = state.selection;
	if (empty) {
		return undefined;
	}
	if (!safeHref) {
		return state.tr.removeMark(from, to, markType);
	}
	return state.tr.addMark(from, to, markType.create({ href: safeHref }));
}
