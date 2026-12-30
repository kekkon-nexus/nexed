import type { EditorFieldMeta, JsonSchemaProperty } from "@/host";

export type FieldKind =
	| "text"
	| "textarea"
	| "number"
	| "boolean"
	| "date"
	| "media"
	| "icon"
	| "select"
	| "object"
	| "array";

export interface SchemaField {
	key: string;
	label: string;
	description?: string;
	kind: FieldKind;
	required: boolean;
	defaultValue?: unknown;
	options?: string[];
	fields?: SchemaField[];
	itemField?: SchemaField;
	editor?: EditorFieldMeta;
}

const RESERVED_KEYS = new Set([
	"id",
	"body",
	"stem",
	"extension",
	"path",
	"meta",
	"navigation",
	"seo",
	"rawbody",
	"fsPath",
	"__hash__",
]);

export function humanizeKey(key: string): string {
	return key
		.replaceAll(/([a-z\d])([A-Z])/gu, "$1 $2")
		.replaceAll(/[_-]+/gu, " ")
		.replace(/^\w/u, (ch) => ch.toUpperCase());
}

function dereferenceSchema(
	schema: JsonSchemaProperty,
	definitions?: Record<string, JsonSchemaProperty>,
): JsonSchemaProperty {
	if (!schema.$ref || !definitions) {
		return schema;
	}
	const refPrefix = "#/definitions/";
	if (!schema.$ref.startsWith(refPrefix)) {
		return schema;
	}
	const defKey = schema.$ref.slice(refPrefix.length);
	const target = definitions[defKey];
	if (!target) {
		return schema;
	}
	return {
		...target,
		$content: schema.$content ?? target.$content,
		default: schema.default ?? target.default,
		description: schema.description ?? target.description,
		title: schema.title ?? target.title,
	};
}

function unwrapSchema(
	rawSchema: JsonSchemaProperty,
	definitions?: Record<string, JsonSchemaProperty>,
): JsonSchemaProperty {
	const schema = dereferenceSchema(rawSchema, definitions);
	const variants = schema.anyOf ?? schema.oneOf;
	if (!variants || variants.length === 0) {
		return schema;
	}
	const nonNull = variants.find((v) => v.type !== "null");
	if (!nonNull) {
		return schema;
	}
	const resolved = dereferenceSchema(nonNull, definitions);
	return {
		...resolved,
		$content: schema.$content ?? resolved.$content,
		default: schema.default ?? resolved.default,
		description: schema.description ?? resolved.description,
		title: schema.title ?? resolved.title,
	};
}

function resolveBaseType(schema: JsonSchemaProperty): string {
	if (Array.isArray(schema.type)) {
		return schema.type.find((t) => t !== "null") ?? "string";
	}
	if (schema.type) {
		return schema.type;
	}
	if (schema.properties) {
		return "object";
	}
	if (schema.items) {
		return "array";
	}
	return "string";
}

function resolveFieldKind(
	schema: JsonSchemaProperty,
	editor?: EditorFieldMeta,
): FieldKind {
	const input = editor?.input;
	if (input === "textarea") return "textarea";
	if (input === "media") return "media";
	if (input === "icon") return "icon";
	if (input === "date") return "date";

	if (Array.isArray(schema.enum) && schema.enum.length > 0) {
		return "select";
	}

	const baseType = resolveBaseType(schema);
	if (baseType === "boolean") return "boolean";
	if (baseType === "number" || baseType === "integer") return "number";
	if (baseType === "object") return "object";
	if (baseType === "array") return "array";
	if (schema.format === "date" || schema.format === "date-time") return "date";

	return "text";
}

function parseField(
	key: string,
	rawSchema: JsonSchemaProperty,
	required: boolean,
	definitions?: Record<string, JsonSchemaProperty>,
): SchemaField | undefined {
	const schema = unwrapSchema(rawSchema, definitions);
	const editor = schema.$content?.editor;
	if (editor?.hidden) {
		return undefined;
	}

	const kind = resolveFieldKind(schema, editor);
	const field: SchemaField = {
		key,
		label: editor?.label ?? schema.title ?? humanizeKey(key),
		description: editor?.description ?? schema.description,
		kind,
		required,
		defaultValue: schema.default,
		editor,
	};

	if (kind === "select" && Array.isArray(schema.enum)) {
		field.options = schema.enum.map(String);
	}

	if (kind === "object" && schema.properties) {
		const req = new Set(schema.required);
		field.fields = Object.entries(schema.properties)
			.map(([childKey, childSchema]) =>
				parseField(childKey, childSchema, req.has(childKey), definitions),
			)
			.filter((f): f is SchemaField => f !== undefined);
	}

	if (kind === "array" && schema.items) {
		const item = parseField("item", schema.items, false, definitions);
		if (item) {
			field.itemField = item;
		}
	}

	return field;
}

function resolveRootSchema(
	schema: JsonSchemaProperty,
	definitionName?: string,
): JsonSchemaProperty {
	if (schema.properties) {
		return schema;
	}
	if (schema.$ref && schema.definitions) {
		return dereferenceSchema(schema, schema.definitions);
	}
	if (schema.definitions) {
		if (definitionName && schema.definitions[definitionName]) {
			return schema.definitions[definitionName];
		}
		const first = Object.values(schema.definitions)[0];
		if (first) {
			return first;
		}
	}
	return schema;
}

export function extractSchemaFields(
	schema: JsonSchemaProperty | undefined,
	options?: { includeReserved?: boolean; definitionName?: string },
): SchemaField[] {
	if (!schema) {
		return [];
	}
	const root = resolveRootSchema(schema, options?.definitionName);
	if (!root.properties) {
		return [];
	}
	const includeReserved = options?.includeReserved ?? false;
	const requiredSet = new Set(root.required);
	const fields: SchemaField[] = [];

	for (const [key, propSchema] of Object.entries(root.properties)) {
		if (!includeReserved && RESERVED_KEYS.has(key)) {
			continue;
		}
		const parsed = parseField(
			key,
			propSchema,
			requiredSet.has(key),
			schema.definitions,
		);
		if (parsed) {
			fields.push(parsed);
		}
	}

	return fields;
}

export function createDefaultValue(field: SchemaField): unknown {
	if (field.defaultValue !== undefined) {
		return structuredClone(field.defaultValue);
	}
	switch (field.kind) {
		case "boolean": {
			return false;
		}
		case "number": {
			return 0;
		}
		case "array": {
			return [];
		}
		case "object": {
			const obj: Record<string, unknown> = {};
			for (const child of field.fields ?? []) {
				obj[child.key] = createDefaultValue(child);
			}
			return obj;
		}
		case "select": {
			return field.options?.[0] ?? "";
		}
		case "date": {
			return new Date().toISOString().slice(0, 10);
		}
		case "text":
		case "textarea":
		case "media":
		case "icon": {
			return "";
		}
	}
}
