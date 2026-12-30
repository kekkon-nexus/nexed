import { describe, expect, it } from "vite-plus/test";

import {
	createDefaultValue,
	extractSchemaFields,
	type JsonSchemaProperty,
} from "@/index";

const homeJsonSchema: JsonSchemaProperty = {
	type: "object",
	properties: {
		id: { type: "string" },
		body: { type: "object" },
		title: {
			type: "string",
			$content: { editor: { label: "Title", description: "Page title." } },
		},
		description: {
			type: "string",
			$content: { editor: { input: "textarea", label: "Description" } },
		},
		image: {
			type: "string",
			$content: { editor: { input: "media", label: "Image" } },
		},
		readingTime: {
			type: "number",
			$content: { editor: { hidden: true } },
		},
		draft: {
			type: "boolean",
			default: false,
			$content: { editor: { label: "Draft" } },
		},
		publishedAt: {
			type: "string",
			format: "date-time",
			$content: { editor: { label: "Published" } },
		},
		links: {
			type: "array",
			default: [],
			items: {
				type: "object",
				properties: {
					label: { type: "string", $content: { editor: { label: "Label" } } },
					to: { type: "string", $content: { editor: { label: "URL" } } },
					icon: {
						type: "string",
						$content: { editor: { input: "icon", label: "Icon" } },
					},
				},
				required: ["label", "to"],
			},
			$content: {
				editor: {
					label: "Hero buttons",
					description: "Buttons under the headline.",
				},
			},
		},
		features: {
			type: "object",
			properties: {
				title: { type: "string", $content: { editor: { label: "Title" } } },
			},
			required: ["title"],
			$content: { editor: { label: "Features" } },
		},
	},
	required: ["title", "description", "features"],
};

describe("extractSchemaFields", () => {
	it("omits reserved and hidden fields and maps $content.editor metadata", () => {
		const fields = extractSchemaFields(homeJsonSchema);
		const keys = fields.map((f) => f.key);
		expect(keys).toEqual([
			"title",
			"description",
			"image",
			"draft",
			"publishedAt",
			"links",
			"features",
		]);

		expect(fields.find((f) => f.key === "title")).toMatchObject({
			kind: "text",
			label: "Title",
			required: true,
		});
		expect(fields.find((f) => f.key === "description")?.kind).toBe("textarea");
		expect(fields.find((f) => f.key === "image")?.kind).toBe("media");
		expect(fields.find((f) => f.key === "draft")?.kind).toBe("boolean");
		expect(fields.find((f) => f.key === "publishedAt")?.kind).toBe("date");

		const links = fields.find((f) => f.key === "links");
		expect(links?.kind).toBe("array");
		expect(links?.itemField?.kind).toBe("object");
		expect(links?.itemField?.fields?.map((f) => [f.key, f.kind])).toEqual([
			["label", "text"],
			["to", "text"],
			["icon", "icon"],
		]);
	});

	it("creates nested default values for objects and arrays", () => {
		const fields = extractSchemaFields(homeJsonSchema);
		const links = fields.find((f) => f.key === "links");
		const features = fields.find((f) => f.key === "features");
		expect(links?.itemField).toBeDefined();
		expect(features).toBeDefined();

		expect(
			links?.itemField ? createDefaultValue(links.itemField) : undefined,
		).toEqual({
			label: "",
			to: "",
			icon: "",
		});
		expect(features ? createDefaultValue(features) : undefined).toEqual({
			title: "",
		});
	});

	it("dereferences @nuxt/content $ref and definitions schemas", () => {
		const nuxtContentSchema: JsonSchemaProperty = {
			$schema: "http://json-schema.org/draft-07/schema#",
			$ref: "#/definitions/blog",
			definitions: {
				blog: {
					type: "object",
					properties: {
						id: { type: "string" },
						title: {
							type: "string",
							$content: { editor: { label: "Title" } },
						},
						publishedAt: {
							type: "string",
							format: "date-time",
							$content: { editor: { label: "Published" } },
						},
						readingTime: {
							type: "number",
							$content: { editor: { hidden: true } },
						},
						draft: {
							type: "boolean",
							default: false,
							$content: { editor: { label: "Draft" } },
						},
					},
					required: ["title", "publishedAt"],
				},
			},
		};

		const fields = extractSchemaFields(nuxtContentSchema, {
			definitionName: "blog",
		});
		expect(fields.map((f) => [f.key, f.kind, f.required])).toEqual([
			["title", "text", true],
			["publishedAt", "date", true],
			["draft", "boolean", false],
		]);
	});
});
