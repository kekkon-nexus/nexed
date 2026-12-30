<script setup lang="ts">
import type { DraftEntry } from "@nexed/core";
import { ref } from "vue";

defineProps<{
	dev: boolean;
	pending: DraftEntry[];
	publishing: boolean;
	error?: string;
	lastCommitUrl?: string;
}>();

const emit = defineEmits<{
	publish: [message: string];
	revert: [fsPath: string];
	revertAll: [];
}>();

const commitMessage = ref("content: update site content");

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
		<p
			v-if="dev"
			class="nx-notice"
		>
			Dev mode is active — edits are written directly to local files on disk.
		</p>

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
					for="nx-commit-msg"
					>Commit message</label
				>
				<input
					id="nx-commit-msg"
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
						@click="emit('revertAll')"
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
				v-if="lastCommitUrl"
				class="nx-success"
			>
				Published:
				<a
					:href="lastCommitUrl"
					target="_blank"
					rel="noreferrer"
					>{{ lastCommitUrl }}</a
				>
			</p>
		</template>
	</div>
</template>
