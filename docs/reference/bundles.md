# Bundles

Bundles are extensions that include a whole set of other extensions, so that you don't have to list them one by one.

## `MarkdownExtension`

Supports [CommonMark](https://commonmark.org/). It includes every extension on the [Extensions](/reference/extensions) page except the [GFM extensions](/reference/extensions#gfm-extensions) and [`HTMLExtension`](/reference/extensions#htmlextension).

`MarkdownExtension` is also what sets up remark. It registers [`remark-parse`](https://github.com/remarkjs/remark/tree/main/packages/remark-parse), and [`remark-stringify`](https://github.com/remarkjs/remark/tree/main/packages/remark-stringify) with these options:

| Option           | Value                | Effect                                                                     |
| ---------------- | -------------------- | -------------------------------------------------------------------------- |
| `bulletOther`    | `"+"`                | A bullet list right after another one is written with `+`.                 |
| `fences`         | `true`               | Code blocks are always fenced, never indented.                             |
| `listItemIndent` | `"one"`              | List item content is indented by one space after the marker.               |
| `rule`           | `"-"`                | Horizontal rules are written as `---`.                                     |
| `join`           | (function)           | Keeps the blank lines that a list item's structure needs.                  |

All other options keep remark-stringify's defaults. [Customising an extension](/extending/customising#changing-the-markdown-output) shows how to change them.

## `GFMExtension`

Supports [GitHub Flavored Markdown](https://github.github.com/gfm/). It includes:

1. `MarkdownExtension`, with everything above
2. `ExtendedAutolinkExtension`
3. `StrikethroughExtension`
4. `TableExtension`
5. `TaskListItemExtension`

See [GitHub Flavored Markdown](/guide/gfm).

## Options

`MarkdownExtension` and `GFMExtension` take the options of the extensions they include, each under its own key:

| Key     | Extension                                                | Options                        |
| ------- | -------------------------------------------------------- | ------------------------------ |
| `image` | [`ImageExtension`](/reference/extensions#imageextension) | `editor`                       |
| `link`  | [`LinkExtension`](/reference/extensions#linkextension)   | `editor`, `linkOnPaste`        |
| `table` | [`TableExtension`](/reference/extensions#tableextension) | `editor` (`GFMExtension` only) |

```ts
const pmu = new ProseMirrorUnified([
  new GFMExtension({ link: { editor: false } }),
]);
```

Always configure an included extension through the bundle. If you list an instance of your own next to the bundle, whichever comes last replaces the other, and its options are lost. The same goes for listing `LinkReferenceExtension` or `ImageReferenceExtension` after a bundle: they bring a `LinkExtension` or `ImageExtension` with default options. The bundles already include them, so there's no need to.

The `texts` option [translates](/guide/translating) the text of the editor's controls, for every extension in the bundle.

If you subclass a bundle and create extensions yourself in `dependencies()`, pass them their options there.

## `HTMLExtension`

Keeps raw HTML, which both bundles drop. It's not a bundle on its own: it doesn't include `MarkdownExtension`, so add it next to `MarkdownExtension` or `GFMExtension`. See [`HTMLExtension`](/reference/extensions#htmlextension).
