import type { DatabaseItem } from "@/host";

export type DraftStatus = "created" | "updated" | "deleted";

export interface DocumentTreeNode {
	name: string;
	fsPath: string;
	type: "directory" | "file";
	routePath?: string;
	title?: string;
	status?: DraftStatus;
	children?: DocumentTreeNode[];
}

export function buildDocumentTree(
	documents: DatabaseItem[],
	statuses?: ReadonlyMap<string, DraftStatus>,
): DocumentTreeNode[] {
	const root: DocumentTreeNode[] = [];
	const dirMap = new Map<string, DocumentTreeNode>();

	function getOrCreateDir(dirPath: string): DocumentTreeNode {
		const existing = dirMap.get(dirPath);
		if (existing) {
			return existing;
		}
		const segments = dirPath.split("/");
		const name = segments.at(-1) ?? dirPath;
		const node: DocumentTreeNode = {
			name,
			fsPath: dirPath,
			type: "directory",
			children: [],
		};
		dirMap.set(dirPath, node);

		if (segments.length === 1) {
			root.push(node);
		} else {
			const parent = getOrCreateDir(segments.slice(0, -1).join("/"));
			parent.children?.push(node);
		}
		return node;
	}

	for (const doc of documents) {
		const fsPath = doc.fsPath ?? doc.id;
		const segments = fsPath.split("/");
		const name = segments.at(-1) ?? fsPath;
		const fileNode: DocumentTreeNode = {
			name,
			fsPath,
			type: "file",
			routePath: doc.path,
			title:
				typeof doc.title === "string" && doc.title.length > 0
					? doc.title
					: name,
			status: statuses?.get(fsPath),
		};

		if (segments.length === 1) {
			root.push(fileNode);
		} else {
			const parent = getOrCreateDir(segments.slice(0, -1).join("/"));
			parent.children?.push(fileNode);
		}
	}

	const sortNodes = (nodes: DocumentTreeNode[]): DocumentTreeNode[] => {
		nodes.sort((a, b) => {
			if (a.type !== b.type) {
				return a.type === "directory" ? -1 : 1;
			}
			return a.name.localeCompare(b.name);
		});
		for (const node of nodes) {
			if (node.children) {
				sortNodes(node.children);
			}
		}
		return nodes;
	};

	return sortNodes(root);
}
