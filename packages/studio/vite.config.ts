import fs from "node:fs";
import path from "node:path";

import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite-plus";
import { parse } from "vue/compiler-sfc";

const config: ReturnType<typeof defineConfig> = defineConfig({
	plugins: [
		{
			name: "studio-vue-tsconfig-paths",
			enforce: "pre",
			resolveId(source, importer) {
				if (
					source.startsWith("@/") &&
					importer?.startsWith(import.meta.dirname)
				) {
					return this.resolve(
						path.resolve(import.meta.dirname, "src", source.slice(2)),
						importer,
						{ skipSelf: true },
					);
				}
				return;
			},
		},
		vue({
			features: {
				customElement: true,
			},
			template: {
				compilerOptions: {
					// Prevent createStaticVNode -> innerHTML so strict Trusted Types
					// (createHTML rejecting "<") never blocks rendering.
					hoistStatic: false,
				},
			},
		}),
	],
	resolve: {
		tsconfigPaths: true,
	},
	pack: {
		entry: ["src/index.ts"],
		fixedExtension: false,
		dts: {
			generator: "tsrs",
			tsrs: { runExternalCode: true },
		},
		sourcemap: true,
		clean: true,
		deps: {
			alwaysBundle: ["@nexed/core", /^prosemirror-/u],
			neverBundle: ["vue", "@floating-ui/dom", "reka-ui"],
			onlyBundle: false,
		},
		plugins: [
			{
				name: "studio-ce-inline-styles",
				resolveId(source) {
					const match = /^([^?]+)\?vue&type=style&index=(\d+)&.*inline/u.exec(
						source,
					);
					if (match?.[1] && match[2]) {
						return `\0studio-ce-style:${match[1]}:${match[2]}`;
					}
					return;
				},
				load(id) {
					if (!id.startsWith("\0studio-ce-style:")) {
						return;
					}
					const rest = id.slice("\0studio-ce-style:".length);
					const sep = rest.lastIndexOf(":");
					const filename = rest.slice(0, sep);
					const index = Number(rest.slice(sep + 1));
					const source = fs.readFileSync(filename, "utf8");
					const { descriptor } = parse(source, { filename });
					const css = descriptor.styles[index]?.content ?? "";
					return {
						code: `export default ${JSON.stringify(css)};`,
						map: { mappings: "" },
						moduleType: "js",
					};
				},
			},
			vue({
				features: {
					customElement: true,
				},
				template: {
					compilerOptions: {
						// Prevent createStaticVNode -> innerHTML so strict Trusted Types
						// (createHTML rejecting "<") never blocks rendering.
						hoistStatic: false,
					},
				},
			}),
		],
	},
	test: {
		name: "@nexed/studio",
		environment: "happy-dom",
	},
});

export default config;
