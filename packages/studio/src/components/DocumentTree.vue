<script setup lang="ts">
import type { DocumentTreeNode } from "@nexed/core";
import { TreeItem, TreeRoot } from "reka-ui";
import { computed, ref } from "vue";

const props = defineProps<{
	items: DocumentTreeNode[];
	selectedFsPath?: string;
}>();

const emit = defineEmits<{
	select: [node: DocumentTreeNode];
	create: [fsPath: string];
	rename: [oldFsPath: string, newFsPath: string];
	delete: [fsPath: string];
}>();

defineOptions({ name: "DocumentTree" });

const creating = ref(false);
const newFilePath = ref("");
const renamingPath = ref<string | undefined>();
const renameValue = ref("");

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
	if (node.type === "file" && renamingPath.value !== node.fsPath) {
		emit("select", node);
	}
}

function startCreate(): void {
	creating.value = true;
	newFilePath.value = "";
}

function cancelCreate(): void {
	creating.value = false;
	newFilePath.value = "";
}

function submitCreate(): void {
	const trimmed = newFilePath.value.trim().replaceAll(/^\/+|\/+$/gu, "");
	if (!trimmed) {
		return;
	}
	emit("create", trimmed);
	cancelCreate();
}

function startRename(fsPath: string): void {
	renamingPath.value = fsPath;
	renameValue.value = fsPath;
}

function cancelRename(): void {
	renamingPath.value = undefined;
	renameValue.value = "";
}

function submitRename(oldFsPath: string): void {
	const trimmed = renameValue.value.trim().replaceAll(/^\/+|\/+$/gu, "");
	if (trimmed && trimmed !== oldFsPath) {
		emit("rename", oldFsPath, trimmed);
	}
	cancelRename();
}
</script>

<template>
	<div class="nx-tree-toolbar">
		<button
			v-if="!creating"
			type="button"
			class="nx-btn nx-btn-xs"
			@click="startCreate"
		>
			+ New file
		</button>
		<form
			v-else
			class="nx-tree-form"
			@submit.prevent="submitCreate"
		>
			<input
				v-model="newFilePath"
				type="text"
				class="nx-input nx-input-xs"
				placeholder="e.g. blog/post.md"
				aria-label="New file path"
				@keydown.escape="cancelCreate"
			/>
			<button
				type="submit"
				class="nx-btn nx-btn-xs nx-btn-primary"
				:disabled="!newFilePath.trim()"
			>
				Create
			</button>
			<button
				type="button"
				class="nx-btn nx-btn-xs"
				@click="cancelCreate"
			>
				Cancel
			</button>
		</form>
	</div>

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

			<form
				v-if="item.value.type === 'file' && renamingPath === item.value.fsPath"
				class="nx-tree-form"
				@click.stop
				@submit.prevent="submitRename(item.value.fsPath)"
			>
				<input
					v-model="renameValue"
					type="text"
					class="nx-input nx-input-xs"
					aria-label="Rename file path"
					@keydown.escape="cancelRename"
				/>
				<button
					type="submit"
					class="nx-btn nx-btn-xs nx-btn-primary"
				>
					Save
				</button>
				<button
					type="button"
					class="nx-btn nx-btn-xs"
					@click="cancelRename"
				>
					Cancel
				</button>
			</form>

			<template v-else>
				<span class="nx-tree-name">{{ item.value.name }}</span>
				<span
					v-if="item.value.status"
					class="nx-status-dot"
					:data-status="item.value.status"
					:title="item.value.status"
				/>
				<span
					v-if="item.value.type === 'file'"
					class="nx-tree-actions"
					@click.stop
				>
					<button
						type="button"
						class="nx-btn nx-btn-xs"
						:aria-label="`Rename ${item.value.name}`"
						title="Rename"
						@click="startRename(item.value.fsPath)"
					>
						✎
					</button>
					<button
						type="button"
						class="nx-btn nx-btn-xs nx-btn-danger"
						:aria-label="`Delete ${item.value.name}`"
						title="Delete"
						@click="emit('delete', item.value.fsPath)"
					>
						×
					</button>
				</span>
			</template>
		</TreeItem>
	</TreeRoot>
</template>
