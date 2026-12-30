import type { ComarkChild, ComarkElement, ComarkTree } from "@/host";

export interface ContentContainer {
	element: HTMLElement;
	contentId: string;
}

export interface ResolvedBlock {
	blockElement: HTMLElement;
	index: number;
}

const NON_CONTENT_TAGS = new Set([
	"STYLE",
	"SCRIPT",
	"LINK",
	"META",
	"NOSCRIPT",
	"TEMPLATE",
]);

export function isComarkElement(node: unknown): node is ComarkElement {
	return Array.isArray(node) && typeof node[0] === "string";
}

export function getNodeTag(node: ComarkElement): string {
	return node[0];
}

export function getNodeProps(node: ComarkElement): Record<string, unknown> {
	return node[1];
}

export function getNodeChildren(node: ComarkElement): ComarkChild[] {
	return node.slice(2) as ComarkChild[];
}

export function getNodeText(node: ComarkChild): string {
	if (typeof node === "string") {
		return node;
	}
	return getNodeChildren(node)
		.map((child) => getNodeText(child))
		.join("");
}

export function findContentContainers(
	root: ParentNode = document,
): ContentContainer[] {
	const elements = root.querySelectorAll<HTMLElement>("[data-content-id]");
	const result: ContentContainer[] = [];
	for (const element of elements) {
		const contentId = element.getAttribute("data-content-id");
		if (contentId) {
			result.push({ element, contentId });
		}
	}
	return result;
}

export function getBlockElements(container: HTMLElement): HTMLElement[] {
	const blocks: HTMLElement[] = [];
	for (const child of container.children) {
		if (child instanceof HTMLElement && !NON_CONTENT_TAGS.has(child.tagName)) {
			blocks.push(child);
		}
	}
	return blocks;
}

// Maps a click/event target inside a `[data-content-id]` container back to
// the direct block child element and its 0-based index in `ComarkTree.nodes`.
export function resolveBlockFromTarget(
	container: HTMLElement,
	target: EventTarget | null,
): ResolvedBlock | undefined {
	if (!(target instanceof Node) || !container.contains(target)) {
		return undefined;
	}
	let current: Node | null = target;
	while (current && current.parentNode !== container) {
		current = current.parentNode;
	}
	if (
		!(current instanceof HTMLElement) ||
		NON_CONTENT_TAGS.has(current.tagName)
	) {
		return undefined;
	}
	const blocks = getBlockElements(container);
	const index = blocks.indexOf(current);
	if (index === -1) {
		return undefined;
	}
	return { blockElement: current, index };
}

const INLINE_TAG_MAP: Record<string, string> = {
	STRONG: "strong",
	B: "strong",
	EM: "em",
	I: "em",
	CODE: "code",
	DEL: "del",
	S: "del",
	A: "a",
	BR: "br",
	SPAN: "span",
};

// Converts the child DOM nodes of a contenteditable block back into Comark
// inline children without touching `innerHTML`.
export function domToComarkChildren(root: Node): ComarkChild[] {
	const children: ComarkChild[] = [];

	for (const child of root.childNodes) {
		if (child.nodeType === Node.TEXT_NODE) {
			const text = child.textContent ?? "";
			if (text.length > 0) {
				children.push(text);
			}
			continue;
		}
		if (!(child instanceof HTMLElement)) {
			continue;
		}

		const mappedTag = INLINE_TAG_MAP[child.tagName];
		if (!mappedTag) {
			// Flatten unknown wrapper elements (e.g. browser-inserted <div> or <font>)
			children.push(...domToComarkChildren(child));
			continue;
		}

		if (mappedTag === "br") {
			children.push(["br", {}]);
			continue;
		}

		const props: Record<string, unknown> = {};
		if (mappedTag === "a") {
			const href = child.getAttribute("href");
			if (href) {
				props["href"] = href;
			}
		}

		const nested = domToComarkChildren(child);
		if (nested.length > 0) {
			children.push([mappedTag, props, ...nested]);
		}
	}

	return children;
}

export function updateComarkBlock(
	tree: ComarkTree,
	index: number,
	element: HTMLElement,
	tagOverride?: string,
): ComarkTree {
	const existing = tree.nodes[index];
	if (!existing) {
		return tree;
	}
	const tag = tagOverride ?? getNodeTag(existing);
	const props = { ...getNodeProps(existing) };

	let nextNode: ComarkElement;
	if (tag === "ul" || tag === "ol") {
		const listItems = [...element.querySelectorAll(":scope > li")].map(
			(li): ComarkElement => ["li", {}, ...domToComarkChildren(li)],
		);
		nextNode = [tag, props, ...listItems];
	} else {
		nextNode = [tag, props, ...domToComarkChildren(element)];
	}

	const nextNodes = [...tree.nodes];
	nextNodes[index] = nextNode;
	return { ...tree, nodes: nextNodes };
}

export function insertComarkBlock(
	tree: ComarkTree,
	afterIndex: number,
	tag = "p",
	text = "",
): ComarkTree {
	const nextNodes = [...tree.nodes];
	const newNode: ComarkElement = text.length > 0 ? [tag, {}, text] : [tag, {}];
	nextNodes.splice(afterIndex + 1, 0, newNode);
	return { ...tree, nodes: nextNodes };
}

export function deleteComarkBlock(tree: ComarkTree, index: number): ComarkTree {
	if (index < 0 || index >= tree.nodes.length) {
		return tree;
	}
	const nextNodes = [...tree.nodes];
	nextNodes.splice(index, 1);
	return { ...tree, nodes: nextNodes };
}
