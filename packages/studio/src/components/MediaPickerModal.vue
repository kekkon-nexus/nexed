<script setup lang="ts">
import {
	getStudioHost,
	isStudioHostAvailable,
	type MediaItem,
} from "@nexed/core";
import {
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogOverlay,
	DialogRoot,
	DialogTitle,
} from "reka-ui";
import { computed, ref, shallowRef, watch } from "vue";

const props = defineProps<{
	open: boolean;
	selected?: string;
}>();

const emit = defineEmits<{
	"update:open": [open: boolean];
	"select": [path: string];
}>();

defineOptions({ name: "MediaPickerModal" });

const IMAGE_EXTENSIONS = new Set([
	"avif",
	"gif",
	"jpeg",
	"jpg",
	"png",
	"svg",
	"webp",
]);

const items = shallowRef<MediaItem[]>([]);
const query = ref("");
const loading = ref(false);
const uploading = ref(false);
const errorMessage = ref<string | undefined>();

function getMediaHost() {
	return isStudioHostAvailable() ? getStudioHost().media : undefined;
}

function getMediaPath(item: MediaItem): string {
	if (item.path) {
		return item.path;
	}
	return item.fsPath.startsWith("/") ? item.fsPath : `/${item.fsPath}`;
}

function isImageItem(item: MediaItem): boolean {
	const ext = (item.extension ?? item.fsPath.split(".").at(-1) ?? "")
		.toLowerCase()
		.replace(/^\./u, "");
	return IMAGE_EXTENSIONS.has(ext);
}

const filteredItems = computed<MediaItem[]>(() => {
	const q = query.value.trim().toLowerCase();
	if (!q) {
		return items.value;
	}
	return items.value.filter((item) => {
		const path = getMediaPath(item).toLowerCase();
		return path.includes(q) || item.fsPath.toLowerCase().includes(q);
	});
});

async function loadMedia(): Promise<void> {
	loading.value = true;
	errorMessage.value = undefined;
	try {
		const mediaHost = getMediaHost();
		if (mediaHost) {
			items.value = await mediaHost.list();
			return;
		}
		const response = await fetch("/__nuxt_studio/medias");
		if (!response.ok) {
			throw new Error(`Failed to load media (${response.status})`);
		}
		const data = (await response.json()) as MediaItem[];
		items.value = Array.isArray(data) ? data : [];
	} catch (error) {
		errorMessage.value = error instanceof Error ? error.message : String(error);
	} finally {
		loading.value = false;
	}
}

function readFileAsDataUrl(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.addEventListener("load", () => {
			resolve(typeof reader.result === "string" ? reader.result : "");
		});
		reader.addEventListener("error", () => {
			reject(new Error("Failed to read file."));
		});
		reader.readAsDataURL(file);
	});
}

async function onFileUpload(event: Event): Promise<void> {
	const input = event.target as HTMLInputElement;
	const file = input.files?.[0];
	if (!file) {
		return;
	}
	uploading.value = true;
	errorMessage.value = undefined;
	try {
		const raw = await readFileAsDataUrl(file);
		const fsPath = file.name.replaceAll(/^\/+/gu, "");
		const ext = fsPath.split(".").at(-1) ?? "";
		const stem = ext ? fsPath.slice(0, -(ext.length + 1)) : fsPath;
		const path = `/${fsPath}`;
		const mediaItem: MediaItem = {
			id: fsPath,
			fsPath,
			path,
			stem,
			extension: ext,
			raw,
		};

		const mediaHost = getMediaHost();
		if (mediaHost) {
			await mediaHost.upsert(fsPath, mediaItem);
		} else {
			const response = await fetch("/__nuxt_studio/medias", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ fsPath, content: raw }),
			});
			if (!response.ok) {
				throw new Error(`Upload failed (${response.status})`);
			}
		}

		await loadMedia();
		emit("select", path);
		emit("update:open", false);
	} catch (error) {
		errorMessage.value = error instanceof Error ? error.message : String(error);
	} finally {
		uploading.value = false;
		input.value = "";
	}
}

async function handleDelete(item: MediaItem): Promise<void> {
	errorMessage.value = undefined;
	try {
		const mediaHost = getMediaHost();
		if (mediaHost) {
			await mediaHost.delete(item.fsPath);
		} else {
			const response = await fetch(
				`/__nuxt_studio/medias/${encodeURIComponent(item.fsPath)}`,
				{ method: "DELETE" },
			);
			if (!response.ok) {
				throw new Error(`Delete failed (${response.status})`);
			}
		}
		await loadMedia();
	} catch (error) {
		errorMessage.value = error instanceof Error ? error.message : String(error);
	}
}

function selectItem(item: MediaItem): void {
	emit("select", getMediaPath(item));
	emit("update:open", false);
}

watch(
	() => props.open,
	(isOpen) => {
		if (isOpen) {
			loadMedia().catch(() => {});
		}
	},
);
</script>

<template>
	<DialogRoot
		:open
		@update:open="emit('update:open', $event)"
	>
		<DialogOverlay class="nx-dialog-overlay" />
		<DialogContent class="nx-dialog-content nx-media-dialog">
			<div class="nx-dialog-header">
				<div>
					<DialogTitle class="nx-dialog-title">Media library</DialogTitle>
					<DialogDescription class="nx-dialog-desc">
						Select an existing asset or upload a new file.
					</DialogDescription>
				</div>
				<DialogClose
					class="nx-btn nx-btn-xs"
					aria-label="Close media library"
				>
					×
				</DialogClose>
			</div>

			<div class="nx-media-toolbar">
				<input
					v-model="query"
					type="search"
					class="nx-input"
					placeholder="Filter media..."
					aria-label="Filter media"
				/>
				<label class="nx-btn nx-btn-sm nx-btn-primary nx-upload-label">
					{{ uploading ? "Uploading..." : "Upload" }}
					<input
						type="file"
						class="nx-sr-only"
						:disabled="uploading"
						@change="onFileUpload"
					/>
				</label>
			</div>

			<p
				v-if="errorMessage"
				class="nx-error"
			>
				{{ errorMessage }}
			</p>

			<div
				v-if="loading"
				class="nx-empty"
				role="status"
			>
				Loading media...
			</div>

			<div
				v-else-if="filteredItems.length === 0"
				class="nx-empty"
			>
				No media files found.
			</div>

			<div
				v-else
				class="nx-media-grid"
			>
				<div
					v-for="item in filteredItems"
					:key="item.fsPath"
					class="nx-media-card"
					:class="{ 'is-selected': selected === getMediaPath(item) }"
				>
					<button
						type="button"
						class="nx-media-select"
						@click="selectItem(item)"
					>
						<img
							v-if="isImageItem(item)"
							:src="item.raw ?? getMediaPath(item)"
							:alt="item.fsPath"
							class="nx-media-thumb"
							loading="lazy"
						/>
						<span
							v-else
							class="nx-media-file-icon"
							>{{ item.extension ?? "FILE" }}</span
						>
						<span class="nx-media-name">{{ item.fsPath }}</span>
					</button>
					<button
						type="button"
						class="nx-btn nx-btn-xs nx-btn-danger nx-media-delete"
						:aria-label="`Delete ${item.fsPath}`"
						title="Delete media"
						@click="handleDelete(item)"
					>
						×
					</button>
				</div>
			</div>
		</DialogContent>
	</DialogRoot>
</template>
