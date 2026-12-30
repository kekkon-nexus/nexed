# @nexed/studio

[![@nexed/studio][npm-img]][npm-url]
[![Node.js][node-img]][node-url]
[![CI][ci-img]][ci-url]
[![License][license-img]](../../LICENSE)

Vue 3 `<nuxt-studio>` custom element for [nexed](https://github.com/kekkon-nexus/nexed): live-page ProseMirror WYSIWYG and a schema-driven YAML/frontmatter sidebar.

> [!CAUTION]
> This package is still in early development and unstable. Expect breaking changes before `1.0.0`.

## Install

```sh
npm install @nexed/studio # or pnpm, yarn, bun, etc.
```

Requires:

- Node.js `>=24.14`
- Vue `>=3.5`
- `nuxt-studio` and `@nuxt/content`

## Setup

Replace `nuxt-studio/app` with an exact-match Vite alias in `nuxt.config.ts`:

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

Importing `@nexed/studio` registers `<nuxt-studio>` automatically. You can also import `NexedStudio`, `NexedStudioElement`, or `registerNexedStudio` directly.

## Theming

```css
nuxt-studio {
	--nx-accent: #00a63e;
}

nuxt-studio::part(sidebar) {
	inline-size: 28rem;
}
```

See the [root README](../../README.md) for schema field mappings, live editing shortcuts, and CSP/Trusted Types details.

## License

[MIT](../../LICENSE) © Ryan Suhartanto

<!-- Badges -->

[npm-img]: https://img.shields.io/npm/v/@nexed/studio
[npm-url]: https://npmx.dev/package/@nexed/studio
[node-img]: https://img.shields.io/node/v/@nexed/studio
[node-url]: https://nodejs.org/
[ci-img]: https://github.com/kekkon-nexus/nexed/actions/workflows/ci.yaml/badge.svg
[ci-url]: https://github.com/kekkon-nexus/nexed/actions/workflows/ci.yaml
[license-img]: https://img.shields.io/github/license/kekkon-nexus/nexed
