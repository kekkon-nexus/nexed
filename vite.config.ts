import oxfmt from "@kekkon-nexus/config/oxfmt";
import oxlint from "@kekkon-nexus/config/oxlint";
import vp from "@kekkon-nexus/config/oxlint/vite-plus";
import vue from "@kekkon-nexus/config/oxlint/vue";
import { defineConfig } from "vite-plus";

const config: ReturnType<typeof defineConfig> = defineConfig({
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
	},
	resolve: {
		tsconfigPaths: true,
	},
	test: {
		projects: ["packages/*"],
	},
});

export default config;
