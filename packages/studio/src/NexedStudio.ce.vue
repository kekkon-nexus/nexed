<script setup lang="ts">
import {
	buildDocumentTree,
	DraftStore,
	extractSchemaFields,
	getStudioHost,
	publishToGitHub,
	type DatabaseItem,
	type DocumentTreeNode as TreeNodeData,
	type DraftEntry,
	type SchemaField,
} from "@nexed/core";
import {
	TabsContent,
	TabsList,
	TabsRoot,
	TabsTrigger,
	ToolbarButton,
	ToolbarRoot,
	ToolbarSeparator,
	ToolbarToggleGroup,
	ToolbarToggleItem,
} from "reka-ui";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";

import DocumentTree from "@/components/DocumentTree.vue";
import PublishPanel from "@/components/PublishPanel.vue";
import SchemaFieldInput from "@/components/SchemaFieldInput.vue";
import { useLiveWysiwyg } from "@/composables/use-live-wysiwyg";

type TabId = "files" | "fields" | "publish";

const host = getStudioHost();
const draftStore = new DraftStore(host);

const expanded = ref(false);
const activeTab = ref<TabId>("fields");
const liveEdit = ref(false);
const colorMode = ref<"light" | "dark">(host.ui.colorMode);
const ready = ref(false);
const toolbarRef = ref<HTMLElement | undefined>();

const documents = ref<DatabaseItem[]>([]);
const selectedFsPath = ref<string | undefined>();
const selectedDoc = ref<DatabaseItem | undefined>();
const pending = ref<DraftEntry[]>([]);

const publishing = ref(false);
const publishError = ref<string | undefined>();
const lastCommitUrl = ref<string | undefined>();

const tree = computed(() =>
	buildDocumentTree(documents.value, draftStore.getStatuses()),
);

const schemaFields = computed<SchemaField[]>(() => {
	if (!selectedFsPath.value) {
		return [];
	}
	const collection = host.collection.getByFsPath(selectedFsPath.value);
	return extractSchemaFields(collection?.schema, {
		definitionName: collection?.name,
	});
});

async function refreshDocuments(): Promise<void> {
	documents.value = await host.document.db.list();
	if (selectedFsPath.value) {
		selectedDoc.value = await host.document.db.get(selectedFsPath.value);
	}
}

async function selectDocument(fsPath: string, navigate = false): Promise<void> {
	selectedFsPath.value = fsPath;
	selectedDoc.value = await host.document.db.get(fsPath);
	if (navigate && selectedDoc.value?.path) {
		host.app.navigateTo(selectedDoc.value.path);
	}
}

function handleTreeSelect(node: TreeNodeData): void {
	if (node.type !== "file") {
		return;
	}
	selectDocument(node.fsPath, Boolean(node.routePath)).catch(() => {});
	activeTab.value = "fields";
}

function toggleSidebar(): void {
	expanded.value = !expanded.value;
	if (expanded.value) {
		host.ui.expandSidebar();
	} else {
		host.ui.collapseSidebar();
	}
}

let updateTimer: ReturnType<typeof setTimeout> | undefined;
function updateField(key: string, value: unknown): void {
	if (!selectedFsPath.value || !selectedDoc.value) {
		return;
	}
	const fsPath = selectedFsPath.value;
	const nextDoc: DatabaseItem = { ...selectedDoc.value, [key]: value };
	selectedDoc.value = nextDoc;

	clearTimeout(updateTimer);
	updateTimer = setTimeout(() => {
		draftStore.updateDocument(fsPath, nextDoc).catch(() => {});
	}, 180);
}

async function handlePublish(message: string): Promise<void> {
	publishing.value = true;
	publishError.value = undefined;
	lastCommitUrl.value = undefined;

	try {
		const prefix = host.meta.git?.commit?.messagePrefix ?? "";
		const result = await publishToGitHub({
			repository: host.repository,
			user: host.user.get(),
			files: pending.value.map((entry) => ({
				fsPath: entry.fsPath,
				status: entry.status,
				content: entry.currentContent,
			})),
			message: `${prefix}${message}`,
		});
		lastCommitUrl.value = result.url;
		draftStore.clearPending();
	} catch (error) {
		publishError.value = error instanceof Error ? error.message : String(error);
	} finally {
		publishing.value = false;
	}
}

async function handleRevert(fsPath: string): Promise<void> {
	await draftStore.revertDocument(fsPath);
	await refreshDocuments();
}

async function handleRevertAll(): Promise<void> {
	await draftStore.revertAll();
	await refreshDocuments();
}

const {
	activeEdit,
	activeMarks,
	toolbarPosition,
	commitActiveEdit,
	removeActiveBlock,
	toggleFormat,
	undoEdit,
	redoEdit,
} = useLiveWysiwyg(host, draftStore, liveEdit, toolbarRef, (fsPath) => {
	selectDocument(fsPath).catch(() => {});
});

const activeMarkValues = computed<("strong" | "em" | "code")[]>(() => {
	const marks: ("strong" | "em" | "code")[] = [];
	if (activeMarks.value.strong) {
		marks.push("strong");
	}
	if (activeMarks.value.em) {
		marks.push("em");
	}
	if (activeMarks.value.code) {
		marks.push("code");
	}
	return marks;
});

watch(
	[activeEdit, toolbarRef],
	([edit, el]) => {
		if (!el || typeof el.showPopover !== "function") {
			return;
		}
		try {
			if (edit) {
				if (!el.matches(":popover-open")) {
					el.showPopover();
				}
			} else if (el.matches(":popover-open")) {
				el.hidePopover();
			}
		} catch {
			// Ignore if Popover API is partially implemented in test environments
		}
	},
	{ flush: "post" },
);

const unsubscribeDrafts = draftStore.subscribe(() => {
	pending.value = draftStore.listPending();
});

onMounted(() => {
	host.on.colorModeChange((mode) => {
		colorMode.value = mode;
	});

	host.on.requestDocumentEdit((fsPath) => {
		if (!expanded.value) {
			toggleSidebar();
		}
		activeTab.value = "fields";
		selectDocument(fsPath).catch(() => {});
	});

	host.on.routeChange(() => {
		const active = host.document.utils.detectActives()[0];
		if (active) {
			selectDocument(active.fsPath).catch(() => {});
		}
	});

	host.on.documentUpdate(() => {
		refreshDocuments().catch(() => {});
	});

	host.on.beforeUnload((event) => {
		if (draftStore.hasPendingChanges()) {
			event.preventDefault();
		}
	});

	async function initOnMounted(): Promise<void> {
		ready.value = true;
		await refreshDocuments();
		const active = host.document.utils.detectActives()[0];
		const first = active?.fsPath ?? documents.value[0]?.fsPath;
		if (first) {
			await selectDocument(first);
		}
	}

	host.on.mounted(() => {
		initOnMounted().catch(() => {});
	});
});

onUnmounted(() => {
	clearTimeout(updateTimer);
	unsubscribeDrafts();
});
</script>

<template>
	<div
		class="nx-root"
		:data-theme="colorMode"
	>
		<button
			v-if="!expanded"
			type="button"
			part="fab"
			class="nx-fab"
			title="Open nexed"
			@click="toggleSidebar"
		>
			nexed
			<span
				v-if="pending.length > 0"
				class="nx-fab-badge"
				>{{ pending.length }}</span
			>
		</button>

		<aside
			v-else
			part="sidebar"
			class="nx-sidebar"
			aria-label="nexed editor sidebar"
		>
			<header class="nx-header">
				<span class="nx-brand">nexed</span>
				<div class="nx-header-actions">
					<button
						type="button"
						class="nx-btn nx-btn-sm"
						:aria-pressed="liveEdit"
						@click="liveEdit = !liveEdit"
					>
						{{ liveEdit ? "Live Edit: ON" : "Live Edit" }}
					</button>
					<button
						type="button"
						class="nx-btn nx-btn-sm"
						aria-label="Collapse sidebar"
						title="Collapse"
						@click="toggleSidebar"
					>
						×
					</button>
				</div>
			</header>

			<TabsRoot
				v-model="activeTab"
				class="nx-tabs-root"
			>
				<TabsList
					class="nx-tabs"
					aria-label="Editor sections"
				>
					<TabsTrigger
						value="files"
						class="nx-tab"
					>
						Files
					</TabsTrigger>
					<TabsTrigger
						value="fields"
						class="nx-tab"
					>
						Fields
					</TabsTrigger>
					<TabsTrigger
						value="publish"
						class="nx-tab"
					>
						Publish
						<span
							v-if="pending.length > 0"
							class="nx-pill"
							>{{ pending.length }}</span
						>
					</TabsTrigger>
				</TabsList>

				<main class="nx-body">
					<div
						v-if="!ready"
						class="nx-empty"
						role="status"
					>
						Loading content database...
					</div>

					<template v-else>
						<TabsContent
							value="files"
							class="nx-tree"
						>
							<DocumentTree
								:items="tree"
								:selected-fs-path="selectedFsPath"
								@select="handleTreeSelect"
							/>
						</TabsContent>

						<TabsContent
							value="fields"
							class="nx-fields"
						>
							<div
								v-if="!selectedDoc"
								class="nx-empty"
							>
								Select a document from Files.
							</div>
							<template v-else>
								<div class="nx-doc-path">{{ selectedFsPath }}</div>
								<div
									v-if="schemaFields.length === 0"
									class="nx-empty"
								>
									No editable schema fields for this collection.
								</div>
								<SchemaFieldInput
									v-for="field in schemaFields"
									:key="field.key"
									:field="field"
									:model-value="selectedDoc[field.key]"
									@update:model-value="updateField(field.key, $event)"
								/>
							</template>
						</TabsContent>

						<TabsContent value="publish">
							<PublishPanel
								:dev="host.meta.dev"
								:pending="pending"
								:publishing="publishing"
								:error="publishError"
								:last-commit-url="lastCommitUrl"
								@publish="handlePublish"
								@revert="handleRevert"
								@revert-all="handleRevertAll"
							/>
						</TabsContent>
					</template>
				</main>
			</TabsRoot>
		</aside>

		<div
			v-if="activeEdit"
			ref="toolbarRef"
			popover="manual"
			class="nx-wysiwyg-popover"
			:style="{
				top: `${toolbarPosition.y}px`,
				left: `${toolbarPosition.x}px`,
			}"
			@mousedown.prevent
		>
			<ToolbarRoot
				part="toolbar"
				aria-label="Text formatting"
				class="nx-wysiwyg-toolbar"
			>
				<ToolbarToggleGroup
					type="multiple"
					aria-label="Inline marks"
					class="nx-toolbar-group"
					:model-value="activeMarkValues"
				>
					<ToolbarToggleItem
						value="strong"
						class="nx-btn nx-btn-xs"
						aria-label="Bold"
						title="Bold (Mod+B)"
						@click="toggleFormat('strong')"
					>
						B
					</ToolbarToggleItem>
					<ToolbarToggleItem
						value="em"
						class="nx-btn nx-btn-xs"
						aria-label="Italic"
						title="Italic (Mod+I)"
						@click="toggleFormat('em')"
					>
						I
					</ToolbarToggleItem>
					<ToolbarToggleItem
						value="code"
						class="nx-btn nx-btn-xs"
						aria-label="Inline code"
						title="Code (Mod+E)"
						@click="toggleFormat('code')"
					>
						Code
					</ToolbarToggleItem>
				</ToolbarToggleGroup>

				<ToolbarSeparator class="nx-toolbar-sep" />

				<ToolbarButton
					class="nx-btn nx-btn-xs"
					aria-label="Undo"
					title="Undo (Mod+Z)"
					@click="undoEdit"
				>
					↶
				</ToolbarButton>
				<ToolbarButton
					class="nx-btn nx-btn-xs"
					aria-label="Redo"
					title="Redo (Mod+Shift+Z)"
					@click="redoEdit"
				>
					↷
				</ToolbarButton>

				<ToolbarSeparator class="nx-toolbar-sep" />

				<ToolbarButton
					class="nx-btn nx-btn-xs nx-btn-primary"
					@click="commitActiveEdit"
				>
					Done
				</ToolbarButton>
				<ToolbarButton
					class="nx-btn nx-btn-xs nx-btn-danger"
					@click="removeActiveBlock"
				>
					Delete
				</ToolbarButton>
			</ToolbarRoot>
		</div>
	</div>
</template>

<style>
:host {
	display: block;
	--_nx-bg: var(--nx-bg, light-dark(#ffffff, #18181b));
	--_nx-bg-subtle: var(--nx-bg-subtle, light-dark(#f4f4f5, #27272a));
	--_nx-border: var(--nx-border, light-dark(#e4e4e7, #3f3f46));
	--_nx-fg: var(--nx-fg, light-dark(#18181b, #f4f4f5));
	--_nx-fg-muted: var(--nx-fg-muted, light-dark(#71717a, #a1a1aa));
	--_nx-accent: var(--nx-accent, #10b981);
	--_nx-accent-fg: var(--nx-accent-fg, #ffffff);
	--_nx-danger: var(--nx-danger, #ef4444);
}

.nx-root {
	color-scheme: light;
	accent-color: var(--_nx-accent);
	scrollbar-color: var(--_nx-border) transparent;
	font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
	font-size: 13px;
	color: var(--_nx-fg);
}

.nx-root[data-theme="dark"] {
	color-scheme: dark;
}

.nx-fab {
	position: fixed;
	inset-block-end: 16px;
	inset-inline-start: 16px;
	z-index: 2147483000;
	display: inline-flex;
	align-items: center;
	gap: 6px;
	min-block-size: 36px;
	padding-block: 8px;
	padding-inline: 14px;
	border: 1px solid var(--_nx-border);
	border-radius: 999px;
	background: var(--_nx-bg);
	color: var(--_nx-fg);
	font: inherit;
	font-weight: 600;
	cursor: pointer;
	box-shadow: 0 4px 16px rgb(0 0 0 / 0.16);
}

.nx-fab-badge,
.nx-pill {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-inline-size: 18px;
	block-size: 18px;
	padding-inline: 5px;
	border-radius: 999px;
	background: var(--_nx-accent);
	color: var(--_nx-accent-fg);
	font-size: 11px;
	font-weight: 600;
}

.nx-sidebar {
	position: fixed;
	inset-block: 0;
	inset-inline-start: 0;
	inline-size: 440px;
	max-inline-size: 100vw;
	z-index: 2147483000;
	display: flex;
	flex-direction: column;
	background: var(--_nx-bg);
	border-inline-end: 1px solid var(--_nx-border);
	box-shadow: 4px 0 24px rgb(0 0 0 / 0.12);
}

.nx-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding-block: 10px;
	padding-inline: 12px;
	border-block-end: 1px solid var(--_nx-border);
}

.nx-brand {
	font-weight: 700;
	font-size: 14px;
	letter-spacing: -0.01em;
}

.nx-header-actions {
	display: flex;
	gap: 6px;
}

.nx-tabs-root {
	display: flex;
	flex-direction: column;
	flex: 1;
	min-block-size: 0;
}

.nx-tabs {
	display: flex;
	border-block-end: 1px solid var(--_nx-border);
	background: var(--_nx-bg-subtle);
}

.nx-tab {
	flex: 1;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: 6px;
	min-block-size: 36px;
	padding-block: 8px;
	padding-inline: 10px;
	border: 0;
	border-block-end: 2px solid transparent;
	background: transparent;
	color: var(--_nx-fg-muted);
	font: inherit;
	font-weight: 500;
	cursor: pointer;
}

.nx-tab[data-state="active"] {
	color: var(--_nx-fg);
	border-block-end-color: var(--_nx-accent);
	background: var(--_nx-bg);
}

/* Native scrolling with scrollbar-color is intentionally kept over Reka UI ScrollArea to stay lightweight. */
.nx-body {
	flex: 1;
	overflow-y: auto;
	padding: 12px;
}

.nx-doc-path {
	margin-block-end: 12px;
	padding-block: 6px;
	padding-inline: 8px;
	border-radius: 6px;
	background: var(--_nx-bg-subtle);
	color: var(--_nx-fg-muted);
	font-family: ui-monospace, SFMono-Regular, monospace;
	font-size: 12px;
}

.nx-field {
	margin-block-end: 12px;
}

.nx-label {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	font-weight: 600;
	margin-block-end: 4px;
}

.nx-req {
	color: var(--_nx-danger);
}

.nx-desc {
	margin: 0 0 6px;
	color: var(--_nx-fg-muted);
	font-size: 12px;
}

.nx-input {
	box-sizing: border-box;
	inline-size: 100%;
	padding-block: 6px;
	padding-inline: 8px;
	border: 1px solid var(--_nx-border);
	border-radius: 6px;
	background: var(--_nx-bg);
	color: var(--_nx-fg);
	font: inherit;
}

.nx-textarea {
	resize: vertical;
}

.nx-switch-row {
	display: flex;
	align-items: center;
	gap: 8px;
}

.nx-switch {
	position: relative;
	display: inline-flex;
	align-items: center;
	inline-size: 34px;
	block-size: 20px;
	padding: 2px;
	border: 1px solid var(--_nx-border);
	border-radius: 999px;
	background: var(--_nx-bg-subtle);
	cursor: pointer;
}

.nx-switch[data-state="checked"] {
	background: var(--_nx-accent);
	border-color: var(--_nx-accent);
}

.nx-switch-thumb {
	display: block;
	inline-size: 14px;
	block-size: 14px;
	border-radius: 999px;
	background: var(--_nx-bg);
	box-shadow: 0 1px 2px rgb(0 0 0 / 0.2);
	transition: transform 0.12s ease;
}

.nx-switch[data-state="checked"] .nx-switch-thumb {
	transform: translateX(14px);
}

.nx-switch-label {
	margin-block-end: 0;
	cursor: pointer;
}

.nx-group {
	border: 1px solid var(--_nx-border);
	border-radius: 8px;
	overflow: hidden;
}

.nx-group-trigger {
	inline-size: 100%;
	display: flex;
	align-items: center;
	gap: 6px;
	padding-block: 8px;
	padding-inline: 10px;
	border: 0;
	background: var(--_nx-bg-subtle);
	color: var(--_nx-fg);
	font: inherit;
	font-weight: 600;
	text-align: start;
	cursor: pointer;
}

.nx-group-content {
	padding: 10px;
}

.nx-array-header {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 8px;
	margin-block-end: 8px;
}

.nx-array-item {
	padding: 8px;
	margin-block-end: 8px;
	border: 1px solid var(--_nx-border);
	border-radius: 6px;
	background: var(--_nx-bg-subtle);
}

.nx-array-item-bar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-block-end: 6px;
}

.nx-array-index {
	font-size: 11px;
	color: var(--_nx-fg-muted);
	font-weight: 600;
}

.nx-array-actions {
	display: flex;
	gap: 4px;
}

.nx-tree-row {
	inline-size: 100%;
	display: flex;
	align-items: center;
	gap: 6px;
	min-block-size: 30px;
	padding-block: 6px;
	padding-inline: 8px;
	border: 0;
	border-radius: 6px;
	background: transparent;
	color: var(--_nx-fg);
	font: inherit;
	text-align: start;
	cursor: pointer;
}

@media (hover: hover) {
	.nx-tree-row:hover {
		background: var(--_nx-bg-subtle);
	}
}

.nx-tree-file.is-selected {
	background: var(--_nx-bg-subtle);
	font-weight: 600;
}

.nx-status-dot {
	margin-inline-start: auto;
	inline-size: 8px;
	block-size: 8px;
	border-radius: 999px;
	background: var(--_nx-accent);
}

.nx-badge {
	padding-block: 1px;
	padding-inline: 6px;
	border-radius: 4px;
	background: var(--_nx-bg-subtle);
	border: 1px solid var(--_nx-border);
	color: var(--_nx-fg-muted);
	font-size: 11px;
}

.nx-btn {
	min-inline-size: 24px;
	min-block-size: 24px;
	padding-block: 6px;
	padding-inline: 10px;
	border: 1px solid var(--_nx-border);
	border-radius: 6px;
	background: var(--_nx-bg);
	color: var(--_nx-fg);
	font: inherit;
	font-weight: 500;
	cursor: pointer;
}

.nx-btn:focus-visible,
.nx-tab:focus-visible,
.nx-input:focus-visible,
.nx-tree-row:focus-visible,
.nx-fab:focus-visible,
.nx-switch:focus-visible,
.nx-group-trigger:focus-visible {
	outline: 2px solid var(--_nx-accent);
	outline-offset: 2px;
}

.nx-btn:disabled {
	opacity: 0.45;
	cursor: not-allowed;
}

.nx-btn-sm {
	padding-block: 4px;
	padding-inline: 8px;
	font-size: 12px;
}

.nx-btn-xs {
	padding-block: 2px;
	padding-inline: 6px;
	font-size: 11px;
}

.nx-btn-primary,
.nx-btn[aria-pressed="true"],
.nx-btn[data-state="on"] {
	background: var(--_nx-accent);
	border-color: var(--_nx-accent);
	color: var(--_nx-accent-fg);
}

.nx-btn-danger {
	color: var(--_nx-danger);
}

.nx-publish-list {
	margin-block-end: 12px;
}

.nx-publish-row {
	display: flex;
	align-items: center;
	gap: 6px;
	padding-block: 6px;
	border-block-end: 1px solid var(--_nx-border);
}

.nx-publish-path {
	flex: 1;
	font-family: ui-monospace, SFMono-Regular, monospace;
	font-size: 12px;
	overflow: hidden;
	text-overflow: ellipsis;
}

.nx-publish-actions {
	display: flex;
	gap: 8px;
	margin-block-start: 10px;
}

.nx-empty,
.nx-notice {
	color: var(--_nx-fg-muted);
	padding-block: 8px;
}

.nx-error {
	color: var(--_nx-danger);
	margin-block-start: 8px;
}

.nx-success {
	color: var(--_nx-accent);
	margin-block-start: 8px;
	word-break: break-all;
}

.nx-wysiwyg-popover {
	position: fixed;
	inset: auto;
	margin: 0;
	padding: 0;
	border: 0;
	background: transparent;
	overflow: visible;
	z-index: 2147483001;
}

.nx-wysiwyg-toolbar {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding-block: 4px;
	padding-inline: 6px;
	border: 1px solid var(--_nx-border);
	border-radius: 8px;
	background: var(--_nx-bg);
	box-shadow: 0 4px 16px rgb(0 0 0 / 0.2);
}

.nx-toolbar-group {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}

.nx-toolbar-sep {
	inline-size: 0;
	block-size: 16px;
	border-inline-start: 1px solid var(--_nx-border);
	margin-inline: 2px;
}
</style>
