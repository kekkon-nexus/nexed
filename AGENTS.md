# AGENTS.md

Humans: [CONTRIBUTING.md](CONTRIBUTING.md). User-facing behavior is in the READMEs.

Read [CONTRIBUTING.md](CONTRIBUTING.md) first for workspace layout, commands, and baseline conventions. This file covers agent-specific rules and the invariants behind those choices.

## Tooling and Checks

- Run `bun run check` and `bun run test` before finishing changes. Pre-commit only blocks on errors and hides warnings.
- `vp check` requires `TSRS_LINT_RUN_EXTERNAL_CODE=1` because `tsconfig.json` uses `vize` `contentMappers` for `.vue` files.
- `check:tsrs` emits `packages/core` declarations to gitignored `packages/core/.tsbuild/` before checking `packages/studio`. This is needed because both packages define `@/*` in `tsconfig.json` `paths`, so `packages/studio/tsconfig.json` uses a composite `references` entry to `../core`.
- Do not add redundant `exclude` or `include` arrays to `tsconfig.json` when `.gitignore` and TypeScript defaults already cover them.
- `packages/studio/vite.config.ts` keeps a scoped `studio-vue-tsconfig-paths` plugin (limited to `importer?.startsWith(import.meta.dirname)`) so Vue's virtual SFC script modules resolve `@/*` without hijacking `@/*` imports inside `packages/core`.

## Invariants and Why

- **Strict CSP and Trusted Types**: target sites enforce `require-trusted-types-for 'script'`, a default policy where `createHTML` rejects `<`, and no `createScript`.
  - Keep `template.compilerOptions.hoistStatic: false` in `packages/studio/vite.config.ts` so Vue never emits `createStaticVNode` (`innerHTML`).
  - Never introduce `innerHTML`, `outerHTML`, `new Function`, or `eval` in built bundles. Verify `packages/*/dist/index.js` after changes that add dependencies or change compilation.
  - Inject live-edit page outlines via `CSSStyleSheet` + `document.adoptedStyleSheets`, not `<style>` tags in `<head>`.
- **Shadow DOM styling**:
  - Do not adopt Tailwind v4 or `@nuxt/ui` inside Shadow DOM: `@property` does not register inside Shadow DOM, and `@nuxt/ui` portals overlays to `document.body`.
  - Keep `rem` units so `<nuxt-studio>` scales with the host root font-size.
  - Keep `<input type="date">` (respects `color-scheme`, avoids `@internationalized/date` bloat) and native `overflow-y: auto` + `scrollbar-color` (lighter than Reka UI `ScrollArea`).
- **Vue-managed DOM safety**: `useLiveWysiwyg` hides the clicked `<ContentRenderer>` block (`element.hidden = true`) and mounts ProseMirror in a sibling element. Never mount ProseMirror directly on Vue-owned nodes, or Vue VDOM reconciliation will break on rerender.
- **Collection schema format**: `@nuxt/content` wraps collection schemas in `{ $ref: "#/definitions/<name>", definitions: { ... } }`. Keep root and nested `$ref` dereferencing in `packages/core/src/schema.ts`.
- **Workspace packaging**:
  - `scripts/publish-config.ts` exists because `bun pm pack` ignores `publishConfig` overrides (`oven-sh/bun#19205`). Keep `prepack`/`postpack` wired and verify with `bun run pack:tgz:all` when touching `package.json` exports.
  - Keep `"@nexed/core": "workspace:*"` in `packages/studio/package.json` (not `"workspace:"`, which Bun 1.5 packs as `""`).
