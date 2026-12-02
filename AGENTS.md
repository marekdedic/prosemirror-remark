# AGENTS.md

This file provides guidance to coding agents when working with code in this repository.

## Commands

- `npm run build` — Vite library build (ESM + CJS) plus bundled `.d.ts` via `unplugin-dts`; the `.d.cts` is a copy of the `.d.ts`. `npm start` is the same in watch mode.
- `npm run lint` — runs `lint:eslint` (which also lints `style/` with `@eslint/css`, its `use-baseline` year matching the `browserslist` target in `package.json`), the `lint:css` group (`lint:css:stylelint`, `stylelint-config-standard` plus `stylelint-no-unsupported-browser-features` checking `style/` against the `browserslist` target) and the `lint:ts` group in parallel: `lint:ts:typecheck` (`tsc --noEmit`) and `lint:ts:attw` (`attw --pack`, validates the published type entry points). Run individually when debugging one of them.
- `npm run check` — runs `check:js-compat` (`es-check` ES2018 over the built `dist/`, so build first). `es-check` doesn't see ES2018 regex features (named groups, lookbehind, Unicode property escapes), because the build turns those regex literals into `RegExp` constructor calls. The `browserslist` target in `package.json` matches what ES2018 needs: Baseline 2019 without Edge 18, and without Firefox before 78 and Safari before 16.4, which lack those regex features.
- `npm test` — single Vitest run with v8 coverage (what CI runs). `npm run test-watch` — Vitest in watch mode for the dev loop.
- `npm run docs:dev` — VitePress dev server for the docs site in `docs/` (`docs:build` / `docs:preview` for the production build). The site is deployed to GitHub Pages on release.
- Single test file: `npx vitest run tests/syntax-extensions/BoldExtension.test.ts`. Filter by test name with `-t "<pattern>"`.

## Architecture

The package plugs [remark](https://github.com/remarkjs/remark) into ProseMirror on top of [`prosemirror-unified`](https://github.com/marekdedic/prosemirror-unified), which owns the conversion machinery. This repo only supplies *extensions*; `prosemirror-unified` builds the schema, input rules, keymaps and the mdast⇄ProseMirror converters from them.

Three layers:

1. **Syntax extensions** (`src/syntax-extensions/`) — one file per Markdown construct, each subclassing `NodeExtension<MdastNode>` or `MarkExtension<MdastNode>` from `prosemirror-unified`. Every extension declares, for a single mdast node type:
   - `unistNodeName()` — the mdast type it handles; `unistToProseMirrorTest()` is overridden only when one mdast type maps to several ProseMirror nodes (e.g. `list` splits into `OrderedListExtension`/`UnorderedListExtension` on `ordered`).
   - `proseMirrorNodeName()`/`proseMirrorNodeSpec()` (or `proseMirrorMarkName()`/`proseMirrorMarkSpec()`) — returning `null` from both means the node contributes no schema entry (see `DefinitionExtension`).
   - `unistNodeToProseMirrorNodes()` and `proseMirrorNodeToUnistNodes()` — the two conversion directions. Marks additionally implement `processConvertedUnistNodes()` to wrap a run of already-converted nodes sharing the mark in a single unist node; marks whose unist node cannot have children (`inlineCode`) override `unistNodeIsLeaf()` to return `true`.
   - Optional `proseMirrorInputRules()`, `proseMirrorKeymap()`, `proseMirrorPlugins()`, `dependencies()` (extensions that require other extensions, e.g. list extensions pull in `ListItemExtension`).
   - Input rules also run on Enter, which they see as a typed `"\n"`. A rule that must not apply on Enter ends in `typedSpace` (`src/utils/typedSpace.ts`) rather than `\s`. A rule that replaces what Enter does, so that the block isn't split after it, is an `EnterInputRule`. A rule that reads a line's text as block syntax (converting the block, or e.g. keeping a fence line literal) passes `inCodeMark: false`, so that it doesn't apply when the matched text is inline code (`wrappingInputRule` takes it in its options-object form).
2. **Bundle extensions** — `MarkdownExtension` (CommonMark) lists all base extensions in `dependencies()` and is the only place `remark-parse`/`remark-stringify` are registered, with the canonical stringify options (`fences`, `listItemIndent: "one"`, `rule: "-"`). `GFMExtension` depends on `MarkdownExtension` plus the three GFM extensions. Ordering matters: `ParagraphExtension` must come first so it is the schema's default block, and `LinkExtension` must precede the other mark extensions so that, when marks cover the same text, the link wraps them; `ItalicExtension` must precede `BoldExtension` so that bold italic text serializes as `***text***` rather than `**_text_**`. Both bundles take the options of the configurable extensions under short keys (`link`, `image`) and pass them on, `GFMExtension` through `MarkdownExtension`. The text of the controls (`src/texts.ts`) is one flat `texts` object, set on the bundle at the top level and passed to every extension it creates. An instance added later replaces an earlier one of the same class whole, so an extension that depends on a configurable one (`LinkReferenceExtension`, `ImageReferenceExtension`) is listed before it, so that the configured instance comes last. `HTMLExtension` is opt-in and in neither bundle: it depends only on `HTMLBlockExtension`/`HTMLInlineExtension`, not on `MarkdownExtension`, whose default instances would replace configured extensions listed before it, which keep raw HTML as uneditable atoms. Both handle the mdast `html` type, and `unistToProseMirrorTest()` can't see a node's parent, so both register a unified transformer (`src/utils/blockHTML.ts`) that marks the block-level ones when parsing.
3. **GFM micromark wiring** — GFM extensions register micromark/mdast plugins through `unifiedInitializationHook()` and the `buildUnifiedExtension()` helper in `src/utils/`, which appends to the processor's `micromarkExtensions`/`fromMarkdownExtensions`/`toMarkdownExtensions` data arrays.

Cross-node state (reference-style links/images needing `definition` nodes) flows through the `context` object threaded by `prosemirror-unified`'s converters; extensions namespace their slice by class name (`context.DefinitionExtension`) and expose a `…ExtensionContext` interface. `postUnistToProseMirrorHook()` runs after the whole tree is converted, once definitions are known.

Everything public must be re-exported from `src/index.ts` — `unplugin-dts` rolls up the declarations reachable from that entry point. `vite.config.ts` externalizes all prosemirror/remark/unified deps; add new peer-style deps to that `external` list.

How extensions render to the DOM and how users customise it (classes, `data-*` state, the opt-in default stylesheet, node views, DOM attribute hooks) is specified in `design/custom-ui.md`. Follow it when changing `toDOM` or a node view.

## Tests

Tests are Vitest `test()` blocks that assert through custom matchers rather than by hand. `createExtensionFixture(extension, otherExtensions)` in `tests/utils/fixture.ts` builds a minimal `ProseMirrorUnified` for the extension under test, with `ParserProviderExtension` (a test-only stand-in supplying remark parse/stringify without the full `MarkdownExtension`), local `Root`/`Paragraph`/`Text` extensions and `otherExtensions`, which come before the extension under test. It also exposes `prosemirror-test-builder` helpers as `fx.b`. Assert with `expect(fx)` and the matchers registered in `tests/utils/matchers.ts`:

- conversion: `toHandleUnistNode`, `toMatchUnistNode`, `toConvertUnistNode`, `toProvideNode`/`toProvideMark`, `toMatchProseMirrorNode`/`toMatchProseMirrorMark`, `toConvertProseMirrorNode`;
- editing: `toTransformInput` (input typed at a given selection, often a `<cursor>` tag in the builder content), `toTransformBlockInput` and `toTransformInlineInput` (input typed in several surrounding contexts), `toTransformCommand`, `toTransformPaste` (text, HTML or a plain-text paste at a given selection), `toTransformTextInput` (text handed to the input rules as replacing a given selection, without going through the DOM, which for example keeps a line break in a text node or brings several characters at once), `toUndoPaste` (a paste followed by undo, with `history()`), `toReportKeymapApplicability`;
- DOM: `toParseDOM`, `toRenderDOM`.

The `toTransform…` matchers run the editor with `pmu.plugins()`, as apps do. They also check the serialized Markdown and that nothing was logged to `console.warn`, so a warning during conversion fails the test. Prefer adding a matcher over repeating assertion logic in tests.

Node views are tested with `renderNodeView` from `tests/utils/node-view.ts`, which mounts the editor with the extension's node views and `pmu.plugins()`, and drives its DOM directly. The bundles have their own tests (`tests/MarkdownExtension.test.ts`, `tests/GFMExtension.test.ts`), and `tests/CommonMarkSpec.test.ts`/`tests/GFMSpec.test.ts` round-trip every spec example, listing the known failures with their cause.
