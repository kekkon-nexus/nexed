<script setup lang="ts">
import type { DraftEntry, DraftSaveStatus } from "@nexed/core";
import { computed, ref, useId } from "vue";

const props = defineProps<{
	dev: boolean;
	saveStatus?: DraftSaveStatus;
	pending: DraftEntry[];
	publishing: boolean;
	error?: string;
	lastCommitUrl?: string;
}>();

const emit = defineEmits<{
	"publish": [message: string];
	"revert": [fsPath: string];
	"revert-all": [];
}>();

const commitMsgId = useId();
const commitMessage = ref("content: update site content");

const safeCommitUrl = computed<string>(() => {
	if (!props.lastCommitUrl) {
		return "";
	}
	try {
		const parsed = new URL(props.lastCommitUrl);
		return parsed.protocol === "https:" || parsed.protocol === "http:"
			? parsed.href
			: "";
	} catch {
		return "";
	}
});

function onSubmit(): void {
	const msg = commitMessage.value.trim();
	if (!msg) {
		return;
	}
	emit("publish", msg);
}
</script>

<template>
	<div class="nx-publish">
		<div
			v-if="dev"
			class="nx-notice"
		>
			<p>
				Dev mode is active — edits are written directly to local files on disk.
			</p>
			<p
				v-if="saveStatus?.state === 'saved' && saveStatus.fsPath"
				class="nx-success"
			>
				Last saved: {{ saveStatus.fsPath }}
			</p>
			<p
				v-else-if="saveStatus?.state === 'error'"
				class="nx-error"
			>
				Save failed: {{ saveStatus.error }}
			</p>
		</div>

		<template v-else>
			<div
				v-if="pending.length === 0"
				class="nx-empty"
			>
				No unpublished changes.
			</div>

			<template v-else>
				<div class="nx-publish-list">
					<div
						v-for="entry in pending"
						:key="entry.fsPath"
						class="nx-publish-row"
					>
						<span class="nx-publish-path">{{ entry.fsPath }}</span>
						<span class="nx-badge">{{ entry.status }}</span>
						<button
							type="button"
							class="nx-btn nx-btn-xs"
							@click="emit('revert', entry.fsPath)"
						>
							Revert
						</button>
					</div>
				</div>

				<label
					class="nx-label"
					:for="commitMsgId"
					>Commit message</label
				>
				<input
					:id="commitMsgId"
					v-model="commitMessage"
					type="text"
					class="nx-input"
					placeholder="content: update page"
				/>

				<div class="nx-publish-actions">
					<button
						type="button"
						class="nx-btn nx-btn-primary"
						:disabled="publishing || !commitMessage.trim()"
						@click="onSubmit"
					>
						{{ publishing ? "Publishing..." : `Publish (${pending.length})` }}
					</button>
					<button
						type="button"
						class="nx-btn nx-btn-danger"
						:disabled="publishing"
						@click="emit('revert-all')"
					>
						Revert all
					</button>
				</div>
			</template>

			<p
				v-if="error"
				class="nx-error"
			>
				{{ error }}
			</p>
			<p
				v-if="safeCommitUrl"
				class="nx-success"
			>
				Published:
				<a
					:href="safeCommitUrl"
					target="_blank"
					rel="noopener noreferrer"
					>{{ safeCommitUrl }}</a
				>
			</p>
		</template>
	</div>
</template>
