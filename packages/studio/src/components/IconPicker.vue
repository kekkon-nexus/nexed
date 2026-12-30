<script setup lang="ts">
import { getStudioHost, isStudioHostAvailable } from "@nexed/core";
import {
	ComboboxAnchor,
	ComboboxContent,
	ComboboxEmpty,
	ComboboxGroup,
	ComboboxInput,
	ComboboxItem,
	ComboboxLabel,
	ComboboxRoot,
	ComboboxTrigger,
	ComboboxViewport,
} from "reka-ui";
import { computed, ref } from "vue";

import { getIconGroups, type IconGroup } from "@/icon-registry";

const props = defineProps<{
	id?: string;
	required?: boolean;
	iconLibraries?: string[];
}>();

const model = defineModel<string>({ default: "" });

defineOptions({ name: "IconPicker" });

const searchTerm = ref("");
const open = ref(false);

const activeLibraries = computed<string[]>(() => {
	if (props.iconLibraries && props.iconLibraries.length > 0) {
		return props.iconLibraries;
	}
	if (isStudioHostAvailable()) {
		const hostLibs = getStudioHost().meta.editor?.iconLibraries;
		if (hostLibs && hostLibs.length > 0) {
			return hostLibs;
		}
	}
	return ["lucide"];
});

const groups = computed<IconGroup[]>(() =>
	getIconGroups(activeLibraries.value, searchTerm.value),
);

const customOption = computed<string | undefined>(() => {
	const trimmed = searchTerm.value.trim();
	if (!trimmed) {
		return;
	}
	const exists = groups.value.some((g) => g.icons.includes(trimmed));
	return exists ? undefined : trimmed;
});

function onSelect(value: unknown): void {
	if (typeof value === "string") {
		model.value = value;
		searchTerm.value = value;
		open.value = false;
	}
}
</script>

<template>
	<ComboboxRoot
		v-model:open="open"
		class="nx-combobox"
		:model-value="model"
		:ignore-filter="true"
		@update:model-value="onSelect"
	>
		<ComboboxAnchor class="nx-combobox-anchor">
			<ComboboxInput
				:id
				v-model="searchTerm"
				class="nx-input nx-combobox-input"
				:placeholder="model || `Search ${activeLibraries.join(', ')}...`"
				:required
				@focus="open = true"
			/>
			<ComboboxTrigger
				type="button"
				class="nx-btn nx-btn-xs nx-combobox-trigger"
				aria-label="Toggle icon options"
			>
				▾
			</ComboboxTrigger>
		</ComboboxAnchor>

		<ComboboxContent
			class="nx-combobox-content"
			position="inline"
		>
			<ComboboxViewport class="nx-combobox-viewport">
				<ComboboxEmpty class="nx-combobox-empty">
					No matching icons.
				</ComboboxEmpty>

				<ComboboxItem
					v-if="customOption"
					:value="customOption"
					class="nx-combobox-item nx-combobox-custom"
				>
					Use "{{ customOption }}"
				</ComboboxItem>

				<ComboboxGroup
					v-for="group in groups"
					:key="group.library"
					class="nx-combobox-group"
				>
					<ComboboxLabel class="nx-combobox-label">
						{{ group.library }}
					</ComboboxLabel>
					<ComboboxItem
						v-for="icon in group.icons"
						:key="icon"
						:value="icon"
						class="nx-combobox-item"
					>
						{{ icon }}
					</ComboboxItem>
				</ComboboxGroup>
			</ComboboxViewport>
		</ComboboxContent>
	</ComboboxRoot>
</template>
