import { EditorState, TextSelection } from "prosemirror-state";
import { describe, expect, it } from "vite-plus/test";

import {
	comarkChildrenToProseMirrorDoc,
	isMarkActive,
	proseMirrorDocToComarkChildren,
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

	it("wraps inline content in a textblock so caret insert and delete work", () => {
		const doc = comarkChildrenToProseMirrorDoc(["Hello"]);
		expect(doc.firstChild?.isTextblock).toBe(true);

		const state = EditorState.create({
			doc,
			selection: TextSelection.create(doc, 6),
		});
		const inserted = state.apply(state.tr.insertText("!", 6));
		expect(proseMirrorDocToComarkChildren(inserted.doc)).toEqual(["Hello!"]);

		const deleted = inserted.apply(inserted.tr.delete(5, 6));
		expect(proseMirrorDocToComarkChildren(deleted.doc)).toEqual(["Hell!"]);
	});
});
