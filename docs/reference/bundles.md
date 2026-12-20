# Bundles

Bundles are extensions that include a whole set of other extensions, so that you don't have to list them one by one.

## `MarkdownExtension`

Supports [CommonMark](https://commonmark.org/). It includes every extension on the [Extensions](/reference/extensions) page except the [GFM extensions](/reference/extensions#gfm-extensions).

`MarkdownExtension` is also what sets up remark. It registers [`remark-parse`](https://github.com/remarkjs/remark/tree/main/packages/remark-parse), and [`remark-stringify`](https://github.com/remarkjs/remark/tree/main/packages/remark-stringify) with these options:

| Option           | Value                | Effect                                                                     |
| ---------------- | -------------------- | -------------------------------------------------------------------------- |
| `fences`         | `true`               | Code blocks are always fenced, never indented.                             |
| `listItemIndent` | `"one"`              | List item content is indented by one space after the marker.               |
| `rule`           | `"-"`                | Horizontal rules are written as `---`.                                     |
| `join`           | (internal function)  | Keeps a blank line between list item children where Markdown needs one to preserve the structure. |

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

Configure an included extension through the bundle rather than by passing your own instance of it next to the bundle. Your instance replaces the bundle's whole, and only if it comes after the bundle in the list. Before it, the bundle's instance replaces yours instead, and your options are lost. The same happens with an extension that includes a configurable one: `LinkReferenceExtension` and `ImageReferenceExtension` include a default `LinkExtension` and `ImageExtension`, so listing either after the bundle replaces the configured instance and loses the bundle's options. The bundles already include both, so there's no need to list them.

The `texts` option holds the text of the editor's controls, for every extension the bundle includes. See [Translating the editor](/guide/translating).

A subclass of a bundle that overrides `dependencies()` creates the extensions itself, so it decides which options they get.

## `HTMLExtension`

Keeps raw HTML, which both bundles drop. It's not a bundle on its own: it doesn't include `MarkdownExtension`, so add it next to `MarkdownExtension` or `GFMExtension`. See [`HTMLExtension`](/reference/extensions#htmlextension).
