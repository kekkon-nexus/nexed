<script setup lang="ts">
import {
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogOverlay,
	AlertDialogRoot,
	AlertDialogTitle,
} from "reka-ui";

defineProps<{
	open: boolean;
	title: string;
	description: string;
	confirmLabel?: string;
}>();

const emit = defineEmits<{
	"update:open": [open: boolean];
	"confirm": [];
}>();

defineOptions({ name: "ConfirmDialog" });
</script>

<template>
	<AlertDialogRoot
		:open
		@update:open="emit('update:open', $event)"
	>
		<AlertDialogOverlay class="nx-dialog-overlay" />
		<AlertDialogContent class="nx-dialog-content">
			<AlertDialogTitle class="nx-dialog-title">
				{{ title }}
			</AlertDialogTitle>
			<AlertDialogDescription class="nx-dialog-desc">
				{{ description }}
			</AlertDialogDescription>
			<div class="nx-dialog-actions">
				<AlertDialogCancel class="nx-btn nx-btn-sm">Cancel</AlertDialogCancel>
				<AlertDialogAction
					class="nx-btn nx-btn-sm nx-btn-danger"
					@click="emit('confirm')"
				>
					{{ confirmLabel ?? "Delete" }}
				</AlertDialogAction>
			</div>
		</AlertDialogContent>
	</AlertDialogRoot>
</template>
