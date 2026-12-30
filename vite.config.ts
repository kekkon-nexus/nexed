import oxfmt from "@kekkon-nexus/config/oxfmt";
import oxlint from "@kekkon-nexus/config/oxlint";
import vp from "@kekkon-nexus/config/oxlint/vite-plus";
import vue from "@kekkon-nexus/config/oxlint/vue";
import { defineConfig } from "vite-plus";
import type { VueOptions } from "vize";

declare module "vite-plus" {
	interface UserConfig {
		vue?: VueOptions;
	}
}

const config: ReturnType<typeof defineConfig> = defineConfig({
	vue: {
		typeChecker: {
			corsaPath: "./node_modules/.bin/tsrs",
		},
		linter: {
			preset: "strict",
			typeAware: true,
			rules: {
				// oxfmt writes void elements as `<img />`.
				"vue/html-self-closing": "off",
				// Destructured props need defaults, and oxlint rejects `= undefined`.
				"script/define-props-destructuring": "off",
				// Vue custom element SFCs use the `.ce.vue` suffix convention.
				"vue/component-file-name-casing": "off",
				// Shadow DOM custom element styles are isolated by the shadow root and style child SFCs.
				"vue/require-scoped-style": "off",
				// Parameterized list/item handlers require passing the item or index argument.
				"vue/v-on-handler-style": "off",
			},
		},
	},
	fmt: { ...oxfmt },
	lint: {
		extends: [oxlint, vp, vue],
		rules: {
			"unicorn/filename-case": [
				"error",
				{ cases: { kebabCase: true, pascalCase: true } },
			],
			// Type checking covers undefined names; oxlint cannot see Vue macros.
			"no-undef": "off",
		},
		env: {
			"builtin": true,
			"shared-node-browser": true,
			"browser": true,
			"node": true,
		},
		options: {
			typeAware: true,
			typeCheck: true,
		},
	},
	staged: {
		"*": "env TSRS_LINT_RUN_EXTERNAL_CODE=1 vp check --fix --no-error-on-unmatched-pattern",
		"*.vue": "vize lint",
		"*.{ts,vue}": () => "bun run check:tsrs",
	},
	resolve: {
		tsconfigPaths: true,
	},
	test: {
		projects: ["packages/*"],
	},
});

export default config;
