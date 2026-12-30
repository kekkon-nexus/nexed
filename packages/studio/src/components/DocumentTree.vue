<script setup lang="ts">
import type { DocumentTreeNode } from "@nexed/core";
import { TreeItem, TreeRoot } from "reka-ui";
import { computed } from "vue";

const props = defineProps<{
	items: DocumentTreeNode[];
	selectedFsPath?: string;
}>();

const emit = defineEmits<{
	select: [node: DocumentTreeNode];
}>();

defineOptions({ name: "DocumentTree" });

function collectDirKeys(nodes: DocumentTreeNode[]): string[] {
	const keys: string[] = [];
	for (const node of nodes) {
		if (node.type === "directory") {
			keys.push(node.fsPath);
			if (node.children) {
				keys.push(...collectDirKeys(node.children));
			}
		}
	}
	return keys;
}

const defaultExpanded = computed(() => collectDirKeys(props.items));

function onItemSelect(node: DocumentTreeNode): void {
	if (node.type === "file") {
		emit("select", node);
	}
}
</script>

<template>
	<TreeRoot
		v-slot="{ flattenItems }"
		class="nx-tree-root"
		aria-label="Content files"
		:items
		:get-key="(item) => item.fsPath"
		:get-children="(item) => item.children"
		:default-expanded
	>
		<TreeItem
			v-for="item in flattenItems"
			:key="item._id"
			v-slot="{ isExpanded }"
			:value="item.value"
			:level="item.level"
			class="nx-tree-row"
			:class="{
				'nx-tree-dir': item.value.type === 'directory',
				'nx-tree-file': item.value.type === 'file',
				'is-selected':
					item.value.type === 'file' && selectedFsPath === item.value.fsPath,
			}"
			:style="{
				paddingInlineStart: `${(item.level - 1) * 0.875 + 0.5}rem`,
			}"
			@select="onItemSelect(item.value)"
		>
			<span
				v-if="item.hasChildren"
				class="nx-tree-caret"
				aria-hidden="true"
				>{{ isExpanded ? "▾" : "▸" }}</span
			>
			<span class="nx-tree-name">{{ item.value.name }}</span>
			<span
				v-if="item.value.status"
				class="nx-status-dot"
				:data-status="item.value.status"
				:title="item.value.status"
			/>
		</TreeItem>
	</TreeRoot>
</template>
