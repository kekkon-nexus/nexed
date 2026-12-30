# Contributing

## Setup

Install [Bun](https://bun.sh/) (`>=1.5`) and Node.js (`>=24.14`), then:

```sh
bun ci
```

`bun ci` installs dependencies from `bun.lock` and configures the git hooks in `.vite-hooks/`.

## Codebase Layout

Bun workspace with two packages (shared dependency versions live in root `package.json` under `workspaces.catalog`):

- `packages/core` (`@nexed/core`): framework-agnostic logic
  - `src/host.ts`: `StudioHost` contract and `getStudioHost()`
  - `src/schema.ts`: JSON Schema parser (`$ref`, `definitions`, `$content.editor`)
  - `src/comark.ts`: `[data-content-id]` block resolution and immutable Comark ops
  - `src/prosemirror.ts`: ProseMirror `Schema` and bidirectional Comark AST bridge
  - `src/tree.ts`: hierarchical document tree builder
  - `src/drafts.ts`: local `DraftStore` synced to `host.document.db`
  - `src/publish.ts`: GitHub Git Data API publisher
- `packages/studio` (`@nexed/studio`): Vue 3 custom element
  - `src/index.ts`: defines and registers `<nuxt-studio>` via `defineCustomElement`
  - `src/NexedStudio.ce.vue`: Shadow DOM sidebar, tabs, and floating toolbar
  - `src/components/DocumentTree.vue`: `reka-ui` `TreeRoot` / `TreeItem`
  - `src/components/SchemaFieldInput.vue`: recursive schema field editor
  - `src/components/PublishPanel.vue`: pending changes, commit message, publish/revert
  - `src/composables/use-live-wysiwyg.ts`: ProseMirror `EditorView`, `@floating-ui/dom`, `adoptedStyleSheets`
- `scripts/`:
  - `publish-config.ts`: swaps `publishConfig.exports` into `exports` on `prepack` and restores on `postpack`
  - `bump.ts`: lockstep version bump, commit, and tag

## Workflow

| Task                         | Command                                                  |
| ---------------------------- | -------------------------------------------------------- |
| Lint, format, and type-check | `bun run check` (`check:vp`, `check:vize`, `check:tsrs`) |
| Format                       | `bun run fmt`                                            |
| Tests                        | `bun run test`                                           |
| Build both packages          | `bun run build`                                          |
| Pack tarballs                | `bun run pack:tgz:all`                                   |

`pre-commit` runs `vp staged` (lint/format autofix, `vize lint` on `*.vue`, `bun run check:tsrs` on `*.{ts,vue}`).

## Conventions

- **Commits**: [Conventional Commits](https://www.conventionalcommits.org/) enforced by `commit-msg` (`@kekkon-nexus/config/commitlint`, no gitmoji). Keep commits atomic per module or concern.
- **Imports**: use `@/*` path aliases for internal imports inside each package (`tsconfig.json` `paths` + Vite `tsconfigPaths`).
- **TypeScript**: TypeScript 7 via `tsrs` with `@kekkon-nexus/config/ts` and `@kekkon-nexus/config/ts/strict`. Explicit types are required for exported symbols (`isolatedDeclarations`).
- **Vue & CSS**: Vue 3.5 macros (`defineModel`, `useId`, `useTemplateRef`), `reka-ui` headless primitives, scoped Shadow DOM CSS with `:host` custom property aliases (`--_nx-*` / `--nx-*`), `color-scheme`, `light-dark()`, `rem` units, logical properties, `calc(infinity * 1px)` for pills, and `calc(infinity)` for `z-index`.
- **Packaging**: workspace `exports` point to `./src/index.ts`; `publishConfig.exports` point to `./dist/index.{d.ts,js}`. Internal workspace dependencies use `"workspace:*"`.

## Releasing

Trigger the `Release` workflow in GitHub Actions with `major`, `minor`, `patch`, or an exact version, or run locally on a clean working tree:

```sh
bun run bump <version|major|minor|patch>
```

Pushing the commit and tag runs `publish.yaml`, which runs `ci.yaml`, attests both tarballs, and publishes to npm with provenance.
