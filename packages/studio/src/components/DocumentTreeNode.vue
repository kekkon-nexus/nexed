<script setup lang="ts">
import type { DocumentTreeNode } from "@nexed/core";
import { ref } from "vue";

defineOptions({ name: "DocumentTreeNode" });

defineProps<{
	node: DocumentTreeNode;
	selectedFsPath?: string;
	depth?: number;
}>();

const emit = defineEmits<{
	select: [node: DocumentTreeNode];
}>();

const open = ref(true);
</script>

<template>
	<div
		role="treeitem"
		:aria-expanded="node.type === 'directory' ? open : undefined"
		:aria-selected="
			node.type === 'file' ? selectedFsPath === node.fsPath : undefined
		"
	>
		<button
			v-if="node.type === 'directory'"
			type="button"
			class="nx-tree-row nx-tree-dir"
			:style="{ paddingInlineStart: `${(depth ?? 0) * 14 + 8}px` }"
			@click="open = !open"
		>
			<span
				class="nx-tree-caret"
				aria-hidden="true"
				>{{ open ? "▾" : "▸" }}</span
			>
			<span class="nx-tree-name">{{ node.name }}</span>
		</button>

		<button
			v-else
			type="button"
			class="nx-tree-row nx-tree-file"
			:class="{ 'is-selected': selectedFsPath === node.fsPath }"
			:style="{ paddingInlineStart: `${(depth ?? 0) * 14 + 12}px` }"
			@click="emit('select', node)"
		>
			<span class="nx-tree-name">{{ node.name }}</span>
			<span
				v-if="node.status"
				class="nx-status-dot"
				:data-status="node.status"
				:title="node.status"
			/>
		</button>

		<div
			v-if="node.type === 'directory' && open && node.children"
			role="group"
		>
			<DocumentTreeNode
				v-for="child in node.children"
				:key="child.fsPath"
				:node="child"
				:selected-fs-path="selectedFsPath"
				:depth="(depth ?? 0) + 1"
				@select="emit('select', $event)"
			/>
		</div>
	</div>
</template>
