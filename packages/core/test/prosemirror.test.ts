import { EditorState, TextSelection } from "prosemirror-state";
import { describe, expect, it } from "vite-plus/test";

import {
	comarkChildrenToProseMirrorDoc,
	createLinkTransaction,
	extractEditableChildren,
	getActiveLinkHref,
	isEditableComarkBlock,
	isMarkActive,
	mergeComarkBlockWithPrevious,
	proseMirrorDocToComarkChildren,
	sanitizeLinkHref,
	splitComarkBlockFromProseMirror,
	updateComarkBlockFromProseMirror,
	type ComarkChild,
	type ComarkTree,
} from "@/index";

describe("ProseMirror <-> Comark bridge", () => {
	it("round-trips inline Comark children with marks and breaks", () => {
		const input: ComarkChild[] = [
			"Edit ",
			["strong", {}, "bold"],
			" and ",
			["em", {}, ["code", {}, "inline"]],
			["br", {}],
			["a", { href: "https://example.com" }, "docs"],
		];

		const doc = comarkChildrenToProseMirrorDoc(input);
		expect(proseMirrorDocToComarkChildren(doc)).toEqual(input);
	});

	it("updates a ComarkTree block immutably from a ProseMirror doc", () => {
		const tree: ComarkTree = {
			nodes: [
				["h1", { id: "welcome" }, "Welcome"],
				["p", {}, "Before"],
			],
		};
		const doc = comarkChildrenToProseMirrorDoc([
			"After ",
			["strong", {}, "edit"],
		]);

		const updated = updateComarkBlockFromProseMirror(tree, 1, doc);
		expect(updated.nodes[1]).toEqual([
			"p",
			{},
			"After ",
			["strong", {}, "edit"],
		]);
		expect(tree.nodes[1]).toEqual(["p", {}, "Before"]);
	});

	it("detects active marks at selection", () => {
		const doc = comarkChildrenToProseMirrorDoc([
			"Plain ",
			["strong", {}, "Bold"],
		]);
		const plainState = EditorState.create({
			doc,
			selection: TextSelection.create(doc, 2),
		});
		expect(isMarkActive(plainState, "strong")).toBe(false);

		const boldState = EditorState.create({
			doc,
			selection: TextSelection.create(doc, 8),
		});
		expect(isMarkActive(boldState, "strong")).toBe(true);
	});

	it("splits and merges editable blocks while protecting custom MDC components", () => {
		expect(isEditableComarkBlock(["p", {}, "Hello"])).toBe(true);
		expect(isEditableComarkBlock(["callout", { type: "info" }, "Note"])).toBe(
			false,
		);

		const tree: ComarkTree = {
			nodes: [
				["callout", { type: "info" }, "Keep me"],
				["p", {}, "Hello world"],
			],
		};

		const doc = comarkChildrenToProseMirrorDoc(["Hello world"]);
		const state = EditorState.create({
			doc,
			selection: TextSelection.create(doc, 5),
		});

		const split = splitComarkBlockFromProseMirror(tree, 1, state);
		expect(split.nodes).toEqual([
			["callout", { type: "info" }, "Keep me"],
			["p", {}, "Hello"],
			["p", {}, " world"],
		]);

		// Merging block 2 into block 1 works
		const merged = mergeComarkBlockWithPrevious(
			split,
			2,
			comarkChildrenToProseMirrorDoc([" world"]),
		);
		expect(merged?.nodes).toEqual([
			["callout", { type: "info" }, "Keep me"],
			["p", {}, "Hello", " world"],
		]);

		// Merging block 1 into custom MDC component block 0 is refused
		expect(mergeComarkBlockWithPrevious(tree, 1, doc)).toBeUndefined();
	});

	it("converts between paragraphs, headings, lists, and blockquotes", () => {
		const tree: ComarkTree = {
			nodes: [["p", {}, "First", ["br", {}], "Second"]],
		};
		const doc = comarkChildrenToProseMirrorDoc(["First", ["br", {}], "Second"]);

		const asList = updateComarkBlockFromProseMirror(tree, 0, doc, "ul");
		expect(asList.nodes[0]).toEqual([
			"ul",
			{},
			["li", {}, "First"],
			["li", {}, "Second"],
		]);
		const firstListNode = asList.nodes[0];
		if (!firstListNode) {
			throw new Error("Expected list node");
		}
		expect(extractEditableChildren(firstListNode)).toEqual([
			"First",
			["br", {}],
			"Second",
		]);

		const asQuote = updateComarkBlockFromProseMirror(
			tree,
			0,
			doc,
			"blockquote",
		);
		expect(asQuote.nodes[0]).toEqual([
			"blockquote",
			{},
			["p", {}, "First", ["br", {}], "Second"],
		]);
	});

	it("applies, reads, and sanitizes link marks", () => {
		expect(sanitizeLinkHref("javascript:alert(1)")).toBeUndefined();
		expect(sanitizeLinkHref("https://example.com")).toBe(
			"https://example.com/",
		);
		expect(sanitizeLinkHref("/docs/intro")).toBe("/docs/intro");

		const doc = comarkChildrenToProseMirrorDoc(["Visit docs"]);
		const state = EditorState.create({
			doc,
			selection: TextSelection.create(doc, 6, 10),
		});

		const tr = createLinkTransaction(state, "https://example.com");
		if (!tr) {
			throw new Error("Expected link transaction");
		}
		const nextState = state.apply(tr);
		expect(isMarkActive(nextState, "link")).toBe(true);
		expect(getActiveLinkHref(nextState)).toBe("https://example.com/");

		const unlinkTr = createLinkTransaction(nextState, "");
		if (!unlinkTr) {
			throw new Error("Expected unlink transaction");
		}
		const unlinked = nextState.apply(unlinkTr);
		expect(isMarkActive(unlinked, "link")).toBe(false);
	});
});
