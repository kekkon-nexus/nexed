import { Schema, type Mark, type Node as PMNode } from "prosemirror-model";
import type { EditorState } from "prosemirror-state";

import { getNodeChildren, getNodeProps, getNodeTag } from "@/comark";
import type { ComarkChild, ComarkElement, ComarkTree } from "@/host";

export type ComarkMarkName = "strong" | "em" | "code" | "del" | "link";

export const comarkSchema: Schema = new Schema({
	nodes: {
		doc: {
			content: "paragraph",
		},
		paragraph: {
			content: "inline*",
			parseDOM: [{ tag: "p" }, { tag: "div" }],
			toDOM: () => ["div", 0],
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
	const paragraph = comarkSchema.node("paragraph", undefined, nodes);
	return comarkSchema.node("doc", undefined, [paragraph]);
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
	const collectInline = (parent: PMNode): void => {
		parent.forEach((node) => {
			if (node.isText && node.text) {
				children.push(wrapWithMarks(node.text, node.marks));
			} else if (node.type.name === "hard_break") {
				children.push(["br", {}]);
			}
		});
	};
	doc.forEach((node) => {
		if (node.isTextblock) {
			collectInline(node);
		} else if (node.isText && node.text) {
			children.push(wrapWithMarks(node.text, node.marks));
		} else if (node.type.name === "hard_break") {
			children.push(["br", {}]);
		}
	});
	return children;
}

export function updateComarkBlockFromProseMirror(
	tree: ComarkTree,
	index: number,
	doc: PMNode,
): ComarkTree {
	const existing = tree.nodes[index];
	if (!existing) {
		return tree;
	}
	const tag = getNodeTag(existing);
	const props = { ...getNodeProps(existing) };
	const nextNode: ComarkElement = [
		tag,
		props,
		...proseMirrorDocToComarkChildren(doc),
	];
	const nextNodes = [...tree.nodes];
	nextNodes[index] = nextNode;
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
