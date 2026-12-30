<script setup lang="ts">
import { createDefaultValue, type SchemaField } from "@nexed/core";

defineOptions({ name: "SchemaFieldInput" });

const props = defineProps<{
	field: SchemaField;
	modelValue: unknown;
}>();

const emit = defineEmits<{
	"update:modelValue": [value: unknown];
}>();

function onTextInput(event: Event): void {
	const target = event.target as
		| HTMLInputElement
		| HTMLTextAreaElement
		| HTMLSelectElement;
	emit("update:modelValue", target.value);
}

function onNumberInput(event: Event): void {
	const target = event.target as HTMLInputElement;
	emit(
		"update:modelValue",
		target.value === "" ? undefined : Number(target.value),
	);
}

function onBooleanInput(event: Event): void {
	const target = event.target as HTMLInputElement;
	emit("update:modelValue", target.checked);
}

function objectValue(): Record<string, unknown> {
	if (
		props.modelValue &&
		typeof props.modelValue === "object" &&
		!Array.isArray(props.modelValue)
	) {
		return props.modelValue as Record<string, unknown>;
	}
	return {};
}

function updateObjectChild(key: string, value: unknown): void {
	emit("update:modelValue", { ...objectValue(), [key]: value });
}

function arrayValue(): unknown[] {
	return Array.isArray(props.modelValue) ? props.modelValue : [];
}

function addArrayItem(): void {
	const item = props.field.itemField
		? createDefaultValue(props.field.itemField)
		: "";
	emit("update:modelValue", [...arrayValue(), item]);
}

function updateArrayItem(index: number, value: unknown): void {
	const next = [...arrayValue()];
	next[index] = value;
	emit("update:modelValue", next);
}

function removeArrayItem(index: number): void {
	const next = [...arrayValue()];
	next.splice(index, 1);
	emit("update:modelValue", next);
}

function moveArrayItem(index: number, delta: -1 | 1): void {
	const list = arrayValue();
	const target = index + delta;
	if (target < 0 || target >= list.length) {
		return;
	}
	const next = [...list];
	const item = next[index];
	next[index] = next[target];
	next[target] = item;
	emit("update:modelValue", next);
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
			<label class="nx-checkbox-row">
				<input
					type="checkbox"
					class="nx-checkbox"
					:checked="Boolean(modelValue)"
					@change="onBooleanInput"
				/>
				<span class="nx-label">{{ field.label }}</span>
			</label>
			<p
				v-if="field.description"
				class="nx-desc"
			>
				{{ field.description }}
			</p>
		</template>

		<template v-else-if="field.kind === 'object'">
			<fieldset class="nx-group">
				<legend class="nx-group-legend">{{ field.label }}</legend>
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
					:model-value="objectValue()[child.key]"
					@update:model-value="updateObjectChild(child.key, $event)"
				/>
			</fieldset>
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
				<div
					v-for="(item, idx) in arrayValue()"
					:key="idx"
					class="nx-array-item"
				>
					<div class="nx-array-item-bar">
						<span class="nx-array-index">#{{ idx + 1 }}</span>
						<div class="nx-array-actions">
							<button
								type="button"
								class="nx-btn nx-btn-xs"
								:disabled="idx === 0"
								@click="moveArrayItem(idx, -1)"
							>
								↑
							</button>
							<button
								type="button"
								class="nx-btn nx-btn-xs"
								:disabled="idx === arrayValue().length - 1"
								@click="moveArrayItem(idx, 1)"
							>
								↓
							</button>
							<button
								type="button"
								class="nx-btn nx-btn-xs nx-btn-danger"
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
				</div>
			</div>
		</template>

		<template v-else>
			<label class="nx-label">
				{{ field.label }}
				<span
					v-if="field.required"
					class="nx-req"
					>*</span
				>
				<span
					v-if="field.kind === 'media' || field.kind === 'icon'"
					class="nx-badge"
				>
					{{ field.kind }}
				</span>
			</label>
			<p
				v-if="field.description"
				class="nx-desc"
			>
				{{ field.description }}
			</p>

			<textarea
				v-if="field.kind === 'textarea'"
				class="nx-input nx-textarea"
				rows="3"
				:value="typeof modelValue === 'string' ? modelValue : ''"
				@input="onTextInput"
			/>
			<select
				v-else-if="field.kind === 'select'"
				class="nx-input"
				:value="typeof modelValue === 'string' ? modelValue : ''"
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
				type="number"
				class="nx-input"
				:value="typeof modelValue === 'number' ? modelValue : ''"
				@input="onNumberInput"
			/>
			<input
				v-else-if="field.kind === 'date'"
				type="date"
				class="nx-input"
				:value="formatDateValue(modelValue)"
				@input="onTextInput"
			/>
			<input
				v-else
				type="text"
				class="nx-input"
				:value="typeof modelValue === 'string' ? modelValue : ''"
				@input="onTextInput"
			/>
		</template>
	</div>
</template>
