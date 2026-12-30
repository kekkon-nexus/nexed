import { describe, expect, it } from "vite-plus/test";

import {
	deleteComarkBlock,
	domToComarkChildren,
	insertComarkBlock,
	resolveBlockFromTarget,
	updateComarkBlock,
	type ComarkTree,
} from "@/index";

describe("comark DOM mapping", () => {
	it("maps a nested click target inside [data-content-id] to the top-level block index", () => {
		const container = document.createElement("div");
		container.setAttribute("data-content-id", "pages:about.md");

		const h1 = document.createElement("h1");
		h1.textContent = "About";
		const p = document.createElement("p");
		const strong = document.createElement("strong");
		strong.textContent = "nexed";
		p.append("Welcome to ", strong);

		container.append(h1, p);

		const resolved = resolveBlockFromTarget(container, strong);
		expect(resolved).toEqual({ blockElement: p, index: 1 });
	});

	it("converts inline DOM elements back to Comark children without innerHTML", () => {
		const p = document.createElement("p");
		const em = document.createElement("em");
		em.textContent = "fast";
		const link = document.createElement("a");
		link.setAttribute("href", "https://example.com");
		link.textContent = "docs";
		p.append("Edit ", em, " in ", link);

		expect(domToComarkChildren(p)).toEqual([
			"Edit ",
			["em", {}, "fast"],
			" in ",
			["a", { href: "https://example.com" }, "docs"],
		]);
	});

	it("updates, inserts, and deletes blocks immutably", () => {
		const tree: ComarkTree = {
			nodes: [
				["h1", { id: "intro" }, "Intro"],
				["p", {}, "Old text"],
			],
		};

		const edited = document.createElement("p");
		edited.textContent = "New text";
		const updated = updateComarkBlock(tree, 1, edited);
		expect(updated.nodes[1]).toEqual(["p", {}, "New text"]);
		expect(tree.nodes[1]).toEqual(["p", {}, "Old text"]);

		const inserted = insertComarkBlock(updated, 0, "p", "Middle");
		expect(inserted.nodes).toHaveLength(3);
		expect(inserted.nodes[1]).toEqual(["p", {}, "Middle"]);

		const removed = deleteComarkBlock(inserted, 1);
		expect(removed.nodes).toHaveLength(2);
	});
});
