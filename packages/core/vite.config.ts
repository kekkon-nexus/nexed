import { defineConfig } from "vite-plus";

const config: ReturnType<typeof defineConfig> = defineConfig({
	pack: {
		entry: ["src/index.ts"],
		fixedExtension: false,
		dts: { generator: "tsrs" },
		sourcemap: true,
		clean: true,
	},
	resolve: {
		tsconfigPaths: true,
	},
	test: {
		name: "@nexed/core",
		environment: "happy-dom",
	},
});

export default config;
