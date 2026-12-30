import path from "node:path";

import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite-plus";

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
			neverBundle: [
				"vue",
				"@nexed/core",
				"@floating-ui/dom",
				"reka-ui",
				/^prosemirror-/u,
			],
		},
		plugins: [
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
