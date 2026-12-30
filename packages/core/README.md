# @nexed/core

[![@nexed/core][npm-img]][npm-url]
[![Node.js][node-img]][node-url]
[![CI][ci-img]][ci-url]
[![License][license-img]](../../LICENSE)

Core host bridge, JSON Schema parser, Comark/ProseMirror mapper, draft store, and GitHub publisher for [nexed](https://github.com/kekkon-nexus/nexed).

> [!CAUTION]
> This package is still in early development and unstable. Expect breaking changes before `1.0.0`.

## Install

```sh
npm install @nexed/core # or pnpm, yarn, bun, etc.
```

Most users only need [`@nexed/studio`](../studio) instead of installing this directly.

## Exports

- **Host bridge**: `getStudioHost`, `isStudioHostAvailable`, and TypeScript types (`StudioHost`, `CollectionInfo`, `DatabaseItem`, `ComarkTree`, `Repository`, `StudioUser`)
- **Schema parser**: `extractSchemaFields`, `createDefaultValue`, `humanizeKey` (reads `@nuxt/content` `$ref`, `definitions`, and `$content.editor` metadata)
- **Comark & ProseMirror**: `comarkSchema`, `comarkChildrenToProseMirrorDoc`, `proseMirrorDocToComarkChildren`, `updateComarkBlockFromProseMirror`, `isMarkActive`, `resolveBlockFromTarget`, `domToComarkChildren`, `updateComarkBlock`, `insertComarkBlock`, `deleteComarkBlock`
- **Tree & drafts**: `buildDocumentTree`, `DraftStore`
- **Publishing**: `publishToGitHub` (GitHub Git Data API)

## License

[MIT](../../LICENSE) © Ryan Suhartanto

<!-- Badges -->

[npm-img]: https://img.shields.io/npm/v/@nexed/core
[npm-url]: https://npmx.dev/package/@nexed/core
[node-img]: https://img.shields.io/node/v/@nexed/core
[node-url]: https://nodejs.org/
[ci-img]: https://github.com/kekkon-nexus/nexed/actions/workflows/ci.yaml/badge.svg
[ci-url]: https://github.com/kekkon-nexus/nexed/actions/workflows/ci.yaml
[license-img]: https://img.shields.io/github/license/kekkon-nexus/nexed
