<script setup lang="ts">
import { createDefaultValue, type SchemaField } from "@nexed/core";
import {
	CollapsibleContent,
	CollapsibleRoot,
	CollapsibleTrigger,
	Label,
	SwitchRoot,
	SwitchThumb,
} from "reka-ui";
import { computed, ref, useId } from "vue";

import MediaPickerModal from "@/components/MediaPickerModal.vue";

const props = defineProps<{
	field: SchemaField;
}>();

const model = defineModel<unknown>();

defineOptions({ name: "SchemaFieldInput" });

const inputId = useId();
const mediaOpen = ref(false);

const objectValue = computed<Record<string, unknown>>(() => {
	const value = model.value;
	if (value && typeof value === "object" && !Array.isArray(value)) {
		return value as Record<string, unknown>;
	}
	return {};
});

const arrayValue = computed<unknown[]>(() =>
	Array.isArray(model.value) ? model.value : [],
);

let nextItemId = 1;
const objectKeys = new WeakMap<object, number>();
const primitiveKeys: number[] = [];

function getItemKey(item: unknown, index: number): number {
	if (item && typeof item === "object") {
		let key = objectKeys.get(item);
		if (key === undefined) {
			key = nextItemId;
			nextItemId += 1;
			objectKeys.set(item, key);
		}
		return key;
	}
	while (primitiveKeys.length <= index) {
		primitiveKeys.push(nextItemId);
		nextItemId += 1;
	}
	return primitiveKeys[index] ?? index;
}

function onTextInput(event: Event): void {
	const target = event.target as
		| HTMLInputElement
		| HTMLTextAreaElement
		| HTMLSelectElement;
	model.value = target.value;
}

function onNumberInput(event: Event): void {
	const target = event.target as HTMLInputElement;
	model.value = target.value === "" ? undefined : Number(target.value);
}

function onBooleanChange(checked: boolean): void {
	model.value = checked;
}

function updateObjectChild(key: string, value: unknown): void {
	model.value = { ...objectValue.value, [key]: value };
}

function addArrayItem(): void {
	const item = props.field.itemField
		? createDefaultValue(props.field.itemField)
		: "";
	model.value = [...arrayValue.value, item];
}

function updateArrayItem(index: number, value: unknown): void {
	const next = [...arrayValue.value];
	next[index] = value;
	model.value = next;
}

function removeArrayItem(index: number): void {
	const next = [...arrayValue.value];
	next.splice(index, 1);
	primitiveKeys.splice(index, 1);
	model.value = next;
}

function moveArrayItem(index: number, delta: -1 | 1): void {
	const list = arrayValue.value;
	const target = index + delta;
	if (target < 0 || target >= list.length) {
		return;
	}
	const next = [...list];
	const item = next[index];
	next[index] = next[target];
	next[target] = item;

	const key = primitiveKeys[index];
	if (key !== undefined && primitiveKeys[target] !== undefined) {
		primitiveKeys[index] = primitiveKeys[target];
		primitiveKeys[target] = key;
	}
	model.value = next;
}

function formatDateValue(value: unknown): string {
	if (typeof value === "string") {
		return value.slice(0, 10);
	}
	if (value instanceof Date) {
		return value.toISOString().slice(0, 10);
	}
	return "";
}
</script>

<template>
	<div class="nx-field">
		<template v-if="field.kind === 'boolean'">
			<div class="nx-switch-row">
				<SwitchRoot
					:id="inputId"
					class="nx-switch"
					:model-value="Boolean(model)"
					@update:model-value="onBooleanChange"
				>
					<SwitchThumb class="nx-switch-thumb" />
				</SwitchRoot>
				<Label
					class="nx-label nx-switch-label"
					:for="inputId"
				>
					{{ field.label }}
				</Label>
			</div>
			<p
				v-if="field.description"
				class="nx-desc"
			>
				{{ field.description }}
			</p>
		</template>

		<template v-else-if="field.kind === 'object'">
			<CollapsibleRoot
				v-slot="{ open }"
				default-open
				class="nx-group"
			>
				<CollapsibleTrigger class="nx-group-trigger">
					<span
						class="nx-tree-caret"
						aria-hidden="true"
						>{{ open ? "▾" : "▸" }}</span
					>
					<span>{{ field.label }}</span>
				</CollapsibleTrigger>
				<CollapsibleContent class="nx-group-content">
					<p
						v-if="field.description"
						class="nx-desc"
					>
						{{ field.description }}
					</p>
					<SchemaFieldInput
						v-for="child in field.fields ?? []"
						:key="child.key"
						:field="child"
						:model-value="objectValue[child.key]"
						@update:model-value="updateObjectChild(child.key, $event)"
					/>
				</CollapsibleContent>
			</CollapsibleRoot>
		</template>

		<template v-else-if="field.kind === 'array'">
			<div class="nx-array">
				<div class="nx-array-header">
					<div>
						<span class="nx-label">{{ field.label }}</span>
						<p
							v-if="field.description"
							class="nx-desc"
						>
							{{ field.description }}
						</p>
					</div>
					<button
						type="button"
						class="nx-btn nx-btn-sm"
						@click="addArrayItem"
					>
						+ Add
					</button>
				</div>
				<ol class="nx-array-list">
					<li
						v-for="(item, idx) in arrayValue"
						:key="getItemKey(item, idx)"
						class="nx-array-item"
					>
						<div class="nx-array-item-bar">
							<span class="nx-array-index">Item {{ idx + 1 }}</span>
							<div class="nx-array-actions">
								<button
									type="button"
									class="nx-btn nx-btn-xs"
									aria-label="Move item up"
									:disabled="idx === 0"
									@click="moveArrayItem(idx, -1)"
								>
									↑
								</button>
								<button
									type="button"
									class="nx-btn nx-btn-xs"
									aria-label="Move item down"
									:disabled="idx === arrayValue.length - 1"
									@click="moveArrayItem(idx, 1)"
								>
									↓
								</button>
								<button
									type="button"
									class="nx-btn nx-btn-xs nx-btn-danger"
									aria-label="Remove item"
									@click="removeArrayItem(idx)"
								>
									×
								</button>
							</div>
						</div>
						<SchemaFieldInput
							v-if="field.itemField"
							:field="field.itemField"
							:model-value="item"
							@update:model-value="updateArrayItem(idx, $event)"
						/>
					</li>
				</ol>
			</div>
		</template>

		<template v-else>
			<Label
				class="nx-label"
				:for="inputId"
			>
				{{ field.label }}
				<span
					v-if="field.required"
					class="nx-req"
					aria-hidden="true"
					>*</span
				>
				<span
					v-if="field.kind === 'media' || field.kind === 'icon'"
					class="nx-badge"
				>
					{{ field.kind }}
				</span>
			</Label>
			<p
				v-if="field.description"
				class="nx-desc"
			>
				{{ field.description }}
			</p>

			<textarea
				v-if="field.kind === 'textarea'"
				:id="inputId"
				class="nx-input nx-textarea"
				rows="3"
				:required="field.required"
				:value="typeof model === 'string' ? model : ''"
				@input="onTextInput"
			/>
			<select
				v-else-if="field.kind === 'select'"
				:id="inputId"
				class="nx-input"
				:required="field.required"
				:value="typeof model === 'string' ? model : ''"
				@change="onTextInput"
			>
				<option
					v-for="opt in field.options ?? []"
					:key="opt"
					:value="opt"
				>
					{{ opt }}
				</option>
			</select>
			<input
				v-else-if="field.kind === 'number'"
				:id="inputId"
				type="number"
				class="nx-input"
				:required="field.required"
				:value="typeof model === 'number' ? model : ''"
				@input="onNumberInput"
			/>
			<!-- Native date input is intentionally kept over Reka UI DatePicker: it respects CSS color-scheme and avoids @internationalized/date bundle overhead. -->
			<input
				v-else-if="field.kind === 'date'"
				:id="inputId"
				type="date"
				class="nx-input"
				:required="field.required"
				:value="formatDateValue(model)"
				@input="onTextInput"
			/>
			<div
				v-else-if="field.kind === 'media'"
				class="nx-media-input-row"
			>
				<input
					:id="inputId"
					type="text"
					class="nx-input"
					:required="field.required"
					:value="typeof model === 'string' ? model : ''"
					@input="onTextInput"
				/>
				<button
					type="button"
					class="nx-btn nx-btn-sm"
					@click="mediaOpen = true"
				>
					Browse
				</button>
				<MediaPickerModal
					:open="mediaOpen"
					:selected="typeof model === 'string' ? model : undefined"
					@update:open="mediaOpen = $event"
					@select="model = $event"
				/>
			</div>
			<input
				v-else
				:id="inputId"
				type="text"
				class="nx-input"
				:required="field.required"
				:value="typeof model === 'string' ? model : ''"
				@input="onTextInput"
			/>
		</template>
	</div>
</template>
