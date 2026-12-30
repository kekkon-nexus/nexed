# nexed

[![@nexed/studio][studio-npm-img]][studio-npm-url]
[![@nexed/core][core-npm-img]][core-npm-url]
[![Node.js][node-img]][node-url]
[![CI][ci-img]][ci-url]
[![License][license-img]](./LICENSE)

A drop-in replacement for Nuxt Studio's client app (`<nuxt-studio>`). Not a fork.

- Live-page inline WYSIWYG editing with ProseMirror (directly on rendered blocks, not in the sidebar)
- Schema-driven YAML and frontmatter sidebar read from `content.config.ts` collections, including `property(...).editor({...})` metadata
- Direct publishing to GitHub via the Git Data API
- Strict CSP and Trusted Types safe (no `innerHTML`, `createStaticVNode`, or `eval`)

`nuxt-studio` stays installed for its module, host (`window.useStudioHost()`), and server routes (`auth`, `medias`, `meta`, `ai`, `sw`, `admin`). `nexed` swaps out only the client bundle.

## Packages

| Package                              | Description                                                                                                    |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| [`@nexed/studio`](./packages/studio) | Vue 3 `<nuxt-studio>` custom element (Shadow DOM, Reka UI, ProseMirror, Floating UI)                           |
| [`@nexed/core`](./packages/core)     | Host types, JSON Schema `$content.editor` parser, Comark/ProseMirror bridge, draft store, and GitHub publisher |

## Install

```sh
bun add @nexed/studio
```

Or with npm:

```sh
npm install @nexed/studio
```

Tested against `nuxt-studio` `1.8.2` and `@nuxt/content` `3.17.1`. Requires Vue `>=3.5` and Node `>=24.14`.

## Setup

Swap `nuxt-studio/app` with an exact-match Vite alias in `nuxt.config.ts`:

```ts
export default defineNuxtConfig({
	vite: {
		resolve: {
			alias: [{ find: /^nuxt-studio\/app$/, replacement: "@nexed/studio" }],
		},
	},
});
```

> [!WARNING]
> Do not use Nuxt's top-level `alias` key. It matches by prefix, catches `nuxt-studio/app/service-worker`, and breaks prerendering with `ENOTDIR`.

Importing `@nexed/studio` registers the `<nuxt-studio>` custom element automatically. When Nuxt Studio activates, its host appends `<nuxt-studio>` to `document.body` and exposes `window.useStudioHost()`.

## Schema Fields

The sidebar reads collection JSON Schemas (including `@nuxt/content` `$ref` and `definitions`) and maps `property(...).editor({...})` options to structured inputs:

| Schema / `editor` option        | Sidebar control                  |
| ------------------------------- | -------------------------------- |
| `z.string()`                    | Text input                       |
| `editor({ input: "textarea" })` | Textarea                         |
| `editor({ input: "media" })`    | Media path input                 |
| `editor({ input: "icon" })`     | Icon input                       |
| `z.number()`                    | Number input                     |
| `z.boolean()`                   | Switch                           |
| `z.date()` / `format: "date"`   | Native date input                |
| `z.enum(...)`                   | Select                           |
| `z.object(...)`                 | Collapsible field group          |
| `z.array(...)`                  | Reorderable list with add/remove |
| `editor({ hidden: true })`      | Omitted from sidebar             |

Reserved Nuxt Content keys (`id`, `body`, `stem`, `extension`, `path`, `meta`, `navigation`, `seo`, `rawbody`, `fsPath`, `__hash__`) are filtered out automatically.

## Live Editing

Toggle **Live Edit** in the sidebar header to click any block inside a `<ContentRenderer>` (`[data-content-id]`):

- Opens a ProseMirror editor in a sibling host so Vue-managed DOM nodes are not mutated in place
- Floating toolbar positioned with `@floating-ui/dom` inside a top-layer `popover="manual"`
- Supports bold (`Mod+B`), italic (`Mod+I`), inline code (`Mod+E`), undo/redo (`Mod+Z` / `Mod+Shift+Z`), block deletion, and `Escape` to commit back to the local SQLite database

## CSP and Trusted Types

Designed for sites enforcing `require-trusted-types-for 'script'` and a default policy where `createHTML` rejects `<` and `createScript` is absent:

- Vue SFCs compile with `hoistStatic: false` so `createStaticVNode` (`innerHTML`) is never emitted
- Live-edit outlines use Constructable Stylesheets (`document.adoptedStyleSheets`) instead of injecting `<style>` tags
- Sidebar styles live in Shadow DOM using `color-scheme`, `light-dark()`, `rem` units, and public `--nx-*` custom properties

## Theming

Override custom properties on `nuxt-studio` or style exposed Shadow parts (`fab`, `sidebar`, `toolbar`):

```css
nuxt-studio {
	--nx-accent: #00a63e;
}

nuxt-studio::part(sidebar) {
	inline-size: 28rem;
}
```

## Development

```sh
bun install
bun run check       # vp check, vize lint, tsrs
bun run test        # vitest (happy-dom)
bun run build       # vp pack for @nexed/core and @nexed/studio
bun run pack:tgz:all
```

## License

[MIT](./LICENSE) © Ryan Suhartanto

<!-- Badges -->

[studio-npm-img]: https://img.shields.io/npm/v/@nexed/studio?label=%40nexed%2Fstudio
[studio-npm-url]: https://npmx.dev/package/@nexed/studio
[core-npm-img]: https://img.shields.io/npm/v/@nexed/core?label=%40nexed%2Fcore
[core-npm-url]: https://npmx.dev/package/@nexed/core
[node-img]: https://img.shields.io/node/v/@nexed/studio
[node-url]: https://nodejs.org/
[ci-img]: https://github.com/kekkon-nexus/nexed/actions/workflows/ci.yaml/badge.svg
[ci-url]: https://github.com/kekkon-nexus/nexed/actions/workflows/ci.yaml
[license-img]: https://img.shields.io/github/license/kekkon-nexus/nexed
