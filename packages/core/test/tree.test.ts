import { describe, expect, it } from "vite-plus/test";

import { buildDocumentTree, type DraftStatus } from "@/index";

describe("buildDocumentTree", () => {
	it("groups files into sorted directories and files with draft statuses", () => {
		const statuses = new Map<string, DraftStatus>([
			["blog/hello.md", "updated"],
		]);
		const tree = buildDocumentTree(
			[
				{ id: "home:index.md", fsPath: "index.md", path: "/", title: "Home" },
				{
					id: "blog:hello.md",
					fsPath: "blog/hello.md",
					path: "/blog/hello",
					title: "Hello",
				},
				{ id: "site:site.yml", fsPath: "site.yml", title: "Site" },
			],
			statuses,
		);

		expect(tree.map((n) => [n.type, n.name])).toEqual([
			["directory", "blog"],
			["file", "index.md"],
			["file", "site.yml"],
		]);
		expect(tree[0]?.children?.[0]).toMatchObject({
			name: "hello.md",
			fsPath: "blog/hello.md",
			routePath: "/blog/hello",
			status: "updated",
		});
	});
});
