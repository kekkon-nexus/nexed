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
import {
	computed,
	onMounted,
	onUnmounted,
	ref,
	shallowRef,
	useTemplateRef,
	watch,
} from "vue";

import ConfirmDialog from "@/components/ConfirmDialog.vue";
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
const toolbarRef = useTemplateRef<HTMLElement>("toolbarRef");

const documents = shallowRef<DatabaseItem[]>([]);
const selectedFsPath = ref<string | undefined>();
const selectedDoc = shallowRef<DatabaseItem | undefined>();
const pending = shallowRef<DraftEntry[]>([]);

const publishing = ref(false);
const publishError = ref<string | undefined>();
const lastCommitUrl = ref<string | undefined>();

const tree = computed<TreeNodeData[]>(() =>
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

interface PendingConfirmation {
	title: string;
	description: string;
	confirmLabel: string;
	onConfirm: () => Promise<void>;
}

const confirmDialog = ref<PendingConfirmation | undefined>();

function requestConfirmation(config: PendingConfirmation): void {
	confirmDialog.value = config;
}

function handleConfirmAction(): void {
	const action = confirmDialog.value?.onConfirm;
	confirmDialog.value = undefined;
	action?.().catch(() => {});
}

async function handleCreateDocument(fsPath: string): Promise<void> {
	const stem =
		fsPath
			.replace(/\.[^.]+$/u, "")
			.split("/")
			.at(-1) ?? "Untitled";
	const initialContent = fsPath.endsWith(".json")
		? "{}\n"
		: `---\ntitle: ${stem}\n---\n`;
	await draftStore.createDocument(fsPath, initialContent);
	await refreshDocuments();
	await selectDocument(fsPath);
	activeTab.value = "fields";
}

async function handleRenameDocument(
	oldFsPath: string,
	newFsPath: string,
): Promise<void> {
	await draftStore.renameDocument(oldFsPath, newFsPath);
	await refreshDocuments();
	if (selectedFsPath.value === oldFsPath) {
		await selectDocument(newFsPath);
	}
}

function handleDeleteDocumentRequest(fsPath: string): void {
	requestConfirmation({
		title: "Delete document?",
		description: `This will remove "${fsPath}" from the content database.`,
		confirmLabel: "Delete",
		onConfirm: async () => {
			await draftStore.deleteDocument(fsPath);
			if (selectedFsPath.value === fsPath) {
				selectedFsPath.value = undefined;
				selectedDoc.value = undefined;
			}
			await refreshDocuments();
		},
	});
}

async function handleRevert(fsPath: string): Promise<void> {
	await draftStore.revertDocument(fsPath);
	await refreshDocuments();
}

function handleRevertAll(): void {
	requestConfirmation({
		title: "Revert all changes?",
		description: `This will discard all ${pending.value.length} pending change(s) and restore their original content.`,
		confirmLabel: "Revert all",
		onConfirm: async () => {
			await draftStore.revertAll();
			await refreshDocuments();
		},
	});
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

function handleRemoveBlockRequest(): void {
	requestConfirmation({
		title: "Delete block?",
		description: "This will remove the selected content block from the page.",
		confirmLabel: "Delete block",
		onConfirm: () => removeActiveBlock(),
	});
}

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
		<aside
			v-if="expanded"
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
					<template v-if="ready">
						<TabsContent
							value="files"
							class="nx-tree"
						>
							<DocumentTree
								:items="tree"
								:selected-fs-path
								@select="handleTreeSelect"
								@create="handleCreateDocument"
								@rename="handleRenameDocument"
								@delete="handleDeleteDocumentRequest"
							/>
						</TabsContent>

						<TabsContent
							value="fields"
							class="nx-fields"
						>
							<template v-if="selectedDoc">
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
									:field
									:model-value="selectedDoc[field.key]"
									@update:model-value="updateField(field.key, $event)"
								/>
							</template>
							<div
								v-else
								class="nx-empty"
							>
								Select a document from Files.
							</div>
						</TabsContent>

						<TabsContent value="publish">
							<PublishPanel
								:dev="host.meta.dev"
								:pending
								:publishing
								:error="publishError"
								:last-commit-url
								@publish="handlePublish"
								@revert="handleRevert"
								@revert-all="handleRevertAll"
							/>
						</TabsContent>
					</template>

					<div
						v-else
						class="nx-empty"
						role="status"
					>
						Loading content database...
					</div>
				</main>
			</TabsRoot>
		</aside>

		<button
			v-else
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
					@click="handleRemoveBlockRequest"
				>
					Delete
				</ToolbarButton>
			</ToolbarRoot>
		</div>

		<ConfirmDialog
			:open="confirmDialog !== undefined"
			:title="confirmDialog?.title ?? ''"
			:description="confirmDialog?.description ?? ''"
			:confirm-label="confirmDialog?.confirmLabel"
			@update:open="
				(open) => {
					if (!open) confirmDialog = undefined;
				}
			"
			@confirm="handleConfirmAction"
		/>
	</div>
</template>

<style>
/* Scoped Shadow DOM CSS with rem units is used instead of Tailwind v4 because @property does not register inside Shadow DOM, while rem intentionally scales with the host root font-size. */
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
	font-size: 0.8125rem;
	color: var(--_nx-fg);
}

.nx-root[data-theme="dark"] {
	color-scheme: dark;
}

.nx-fab {
	position: fixed;
	inset-block-end: 1rem;
	inset-inline-start: 1rem;
	z-index: calc(infinity);
	display: inline-flex;
	align-items: center;
	gap: 0.375rem;
	min-block-size: 2.25rem;
	padding-block: 0.5rem;
	padding-inline: 0.875rem;
	border: 1px solid var(--_nx-border);
	border-radius: calc(infinity * 1px);
	background: var(--_nx-bg);
	color: var(--_nx-fg);
	font: inherit;
	font-weight: 600;
	cursor: pointer;
	box-shadow: 0 0.25rem 1rem rgb(0 0 0 / 0.16);
}

.nx-fab-badge,
.nx-pill {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-inline-size: 1.125rem;
	block-size: 1.125rem;
	padding-inline: 0.3125rem;
	border-radius: calc(infinity * 1px);
	background: var(--_nx-accent);
	color: var(--_nx-accent-fg);
	font-size: 0.6875rem;
	font-weight: 600;
}

.nx-sidebar {
	position: fixed;
	inset-block: 0;
	inset-inline-start: 0;
	inline-size: 27.5rem;
	max-inline-size: 100vw;
	z-index: calc(infinity);
	display: flex;
	flex-direction: column;
	background: var(--_nx-bg);
	border-inline-end: 1px solid var(--_nx-border);
	box-shadow: 0.25rem 0 1.5rem rgb(0 0 0 / 0.12);
}

.nx-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding-block: 0.625rem;
	padding-inline: 0.75rem;
	border-block-end: 1px solid var(--_nx-border);
}

.nx-brand {
	font-weight: 700;
	font-size: 0.875rem;
	letter-spacing: -0.01em;
}

.nx-header-actions {
	display: flex;
	gap: 0.375rem;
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
	gap: 0.375rem;
	min-block-size: 2.25rem;
	padding-block: 0.5rem;
	padding-inline: 0.625rem;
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
	padding: 0.75rem;
}

.nx-doc-path {
	margin-block-end: 0.75rem;
	padding-block: 0.375rem;
	padding-inline: 0.5rem;
	border-radius: 0.375rem;
	background: var(--_nx-bg-subtle);
	color: var(--_nx-fg-muted);
	font-family: ui-monospace, SFMono-Regular, monospace;
	font-size: 0.75rem;
}

.nx-field {
	margin-block-end: 0.75rem;
}

.nx-label {
	display: inline-flex;
	align-items: center;
	gap: 0.375rem;
	font-weight: 600;
	margin-block-end: 0.25rem;
}

.nx-req {
	color: var(--_nx-danger);
}

.nx-desc {
	margin: 0 0 0.375rem;
	color: var(--_nx-fg-muted);
	font-size: 0.75rem;
}

.nx-input {
	box-sizing: border-box;
	inline-size: 100%;
	padding-block: 0.375rem;
	padding-inline: 0.5rem;
	border: 1px solid var(--_nx-border);
	border-radius: 0.375rem;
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
	gap: 0.5rem;
}

.nx-switch {
	position: relative;
	display: inline-flex;
	align-items: center;
	inline-size: 2.125rem;
	block-size: 1.25rem;
	padding: 0.125rem;
	border: 1px solid var(--_nx-border);
	border-radius: calc(infinity * 1px);
	background: var(--_nx-bg-subtle);
	cursor: pointer;
}

.nx-switch[data-state="checked"] {
	background: var(--_nx-accent);
	border-color: var(--_nx-accent);

	& .nx-switch-thumb {
		translate: 0.875rem 0;
	}
}

.nx-switch-thumb {
	display: block;
	inline-size: 0.875rem;
	block-size: 0.875rem;
	border-radius: calc(infinity * 1px);
	background: var(--_nx-bg);
	box-shadow: 0 1px 2px rgb(0 0 0 / 0.2);
}

@media (prefers-reduced-motion: no-preference) {
	.nx-switch-thumb {
		transition: translate 0.12s ease;
	}
}

.nx-switch-label {
	margin-block-end: 0;
	cursor: pointer;
}

.nx-group {
	border: 1px solid var(--_nx-border);
	border-radius: 0.5rem;
	overflow: hidden;
}

.nx-group-trigger {
	inline-size: 100%;
	display: flex;
	align-items: center;
	gap: 0.375rem;
	padding-block: 0.5rem;
	padding-inline: 0.625rem;
	border: 0;
	background: var(--_nx-bg-subtle);
	color: var(--_nx-fg);
	font: inherit;
	font-weight: 600;
	text-align: start;
	cursor: pointer;
}

.nx-group-content {
	padding: 0.625rem;
}

.nx-array-header {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 0.5rem;
	margin-block-end: 0.5rem;
}

.nx-array-list {
	list-style: none;
	margin: 0;
	padding: 0;
}

.nx-array-item {
	padding: 0.5rem;
	margin-block-end: 0.5rem;
	border: 1px solid var(--_nx-border);
	border-radius: 0.375rem;
	background: var(--_nx-bg-subtle);
}

.nx-array-item-bar {
	display: flex;
	align-items: center;
	justify-content: space-between;
	margin-block-end: 0.375rem;
}

.nx-array-index {
	font-size: 0.6875rem;
	color: var(--_nx-fg-muted);
	font-weight: 600;
}

.nx-array-actions {
	display: flex;
	gap: 0.25rem;
}

.nx-tree-row {
	inline-size: 100%;
	display: flex;
	align-items: center;
	gap: 0.375rem;
	min-block-size: 1.875rem;
	padding-block: 0.375rem;
	padding-inline: 0.5rem;
	border: 0;
	border-radius: 0.375rem;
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
	inline-size: 0.5rem;
	block-size: 0.5rem;
	border-radius: calc(infinity * 1px);
	background: var(--_nx-accent);
}

.nx-badge {
	padding-block: 0.0625rem;
	padding-inline: 0.375rem;
	border-radius: 0.25rem;
	background: var(--_nx-bg-subtle);
	border: 1px solid var(--_nx-border);
	color: var(--_nx-fg-muted);
	font-size: 0.6875rem;
}

.nx-btn {
	min-inline-size: 1.5rem;
	min-block-size: 1.5rem;
	padding-block: 0.375rem;
	padding-inline: 0.625rem;
	border: 1px solid var(--_nx-border);
	border-radius: 0.375rem;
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
	padding-block: 0.25rem;
	padding-inline: 0.5rem;
	font-size: 0.75rem;
}

.nx-btn-xs {
	padding-block: 0.125rem;
	padding-inline: 0.375rem;
	font-size: 0.6875rem;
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
	margin-block-end: 0.75rem;
}

.nx-publish-row {
	display: flex;
	align-items: center;
	gap: 0.375rem;
	padding-block: 0.375rem;
	border-block-end: 1px solid var(--_nx-border);
}

.nx-publish-path {
	flex: 1;
	font-family: ui-monospace, SFMono-Regular, monospace;
	font-size: 0.75rem;
	overflow: hidden;
	text-overflow: ellipsis;
}

.nx-publish-actions {
	display: flex;
	gap: 0.5rem;
	margin-block-start: 0.625rem;
}

.nx-empty,
.nx-notice {
	color: var(--_nx-fg-muted);
	padding-block: 0.5rem;
}

.nx-error {
	color: var(--_nx-danger);
	margin-block-start: 0.5rem;
}

.nx-success {
	color: var(--_nx-accent);
	margin-block-start: 0.5rem;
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
	z-index: calc(infinity);
}

.nx-wysiwyg-toolbar {
	display: inline-flex;
	align-items: center;
	gap: 0.25rem;
	padding-block: 0.25rem;
	padding-inline: 0.375rem;
	border: 1px solid var(--_nx-border);
	border-radius: 0.5rem;
	background: var(--_nx-bg);
	box-shadow: 0 0.25rem 1rem rgb(0 0 0 / 0.2);
}

.nx-toolbar-group {
	display: inline-flex;
	align-items: center;
	gap: 0.25rem;
}

.nx-tree-toolbar {
	margin-block-end: 0.5rem;
}

.nx-tree-form {
	display: flex;
	align-items: center;
	gap: 0.25rem;
	flex: 1;
	min-inline-size: 0;
}

.nx-input-xs {
	padding-block: 0.1875rem;
	padding-inline: 0.375rem;
	font-size: 0.75rem;
}

.nx-tree-name {
	flex: 1;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.nx-tree-actions {
	display: inline-flex;
	align-items: center;
	gap: 0.1875rem;
	margin-inline-start: auto;
}

.nx-dialog-overlay {
	position: fixed;
	inset: 0;
	z-index: calc(infinity);
	background: rgb(0 0 0 / 0.45);
}

.nx-dialog-content {
	position: fixed;
	inset-block-start: 50%;
	inset-inline-start: 50%;
	translate: -50% -50%;
	z-index: calc(infinity);
	inline-size: min(22rem, calc(100vw - 2rem));
	padding: 1rem;
	border: 1px solid var(--_nx-border);
	border-radius: 0.5rem;
	background: var(--_nx-bg);
	color: var(--_nx-fg);
	box-shadow: 0 0.75rem 2rem rgb(0 0 0 / 0.28);
}

.nx-dialog-title {
	margin: 0 0 0.375rem;
	font-size: 0.9375rem;
	font-weight: 600;
}

.nx-dialog-desc {
	margin: 0 0 1rem;
	color: var(--_nx-fg-muted);
	font-size: 0.8125rem;
	line-height: 1.4;
}

.nx-dialog-actions {
	display: flex;
	justify-content: flex-end;
	gap: 0.5rem;
}

.nx-toolbar-sep {
	inline-size: 0;
	block-size: 1rem;
	border-inline-start: 1px solid var(--_nx-border);
	margin-inline: 0.125rem;
}
</style>
