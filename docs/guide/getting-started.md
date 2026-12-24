# Getting started

## Installation

Install prosemirror-remark together with prosemirror-unified and the ProseMirror packages it works with:

::: code-group

```sh [npm]
npm install prosemirror-remark prosemirror-unified prosemirror-history prosemirror-model prosemirror-state prosemirror-tables prosemirror-transform prosemirror-view
```

```sh [pnpm]
pnpm add prosemirror-remark prosemirror-unified prosemirror-history prosemirror-model prosemirror-state prosemirror-tables prosemirror-transform prosemirror-view
```

```sh [yarn]
yarn add prosemirror-remark prosemirror-unified prosemirror-history prosemirror-model prosemirror-state prosemirror-tables prosemirror-transform prosemirror-view
```

:::

prosemirror-unified and the ProseMirror packages above are peer dependencies, so your project shares one copy of them with prosemirror-remark.

## Setting up an editor

Create a `ProseMirrorUnified` adapter with `MarkdownExtension`, then use it to build the editor:

```ts
import { MarkdownExtension } from "prosemirror-remark";
import { EditorState } from "prosemirror-state";
import { ProseMirrorUnified } from "prosemirror-unified";
import { EditorView } from "prosemirror-view";

const pmu = new ProseMirrorUnified([new MarkdownExtension()]);

const view = new EditorView(document.querySelector("#editor")!, {
  state: EditorState.create({
    doc: pmu.parse("# Hello\n\nThis is **Markdown**."),
    plugins: pmu.plugins(),
    schema: pmu.schema(),
  }),
  nodeViews: pmu.nodeViews(),
  dispatchTransaction: (tr): void => {
    view.updateState(view.state.apply(tr));
    console.log(pmu.serialize(view.state.doc));
  },
});
```

The adapter gives you everything the editor needs:

- `schema()`: the ProseMirror schema with every node and mark the extensions provide.
- `parse(markdown)`: turns a Markdown string into a ProseMirror document, here used for the initial content.
- `serialize(doc)`: turns the editor's document back into Markdown, here logged on every change.
- `plugins()`: everything that makes the editor interactive, such as typing `## ` to start a heading, pressing `Mod-b` for bold, pasting Markdown, and [popovers for editing links and images](/reference/extensions#popover-editors). It includes ProseMirror's base keymap, so put a keymap of your own before it.
- `nodeViews()`: interactive elements inside the document, such as the language field of code blocks and the checkboxes of [task lists](/guide/gfm#task-list-checkboxes).

Undo and redo aren't included. Add them with `history()` from [`prosemirror-history`](https://github.com/ProseMirror/prosemirror-history) and a keymap for its commands.

See the [prosemirror-unified API reference](https://marekdedic.github.io/prosemirror-unified/guide/api) for details on each method.

## Styling

Load ProseMirror's own stylesheet and the default styles of prosemirror-remark:

```ts
import "prosemirror-view/style/prosemirror.css";
import "prosemirror-remark/style.css";
```

The second one is optional, but without it or your own CSS, the popovers show up as plain blocks below the editor. See [Styling the editor](/guide/styling) for how to change the styles.

## Browser support

prosemirror-remark supports Chrome 66, Edge 79, Firefox 78 and Safari 16.4 (also on iOS), and newer versions of them.

Some of its dependencies use newer JavaScript syntax. To support Chrome before 75, compile your dependencies in `node_modules` for the browsers you support, not only your own code. Many build tools leave them out by default. No polyfills are needed.

## Next steps

- [GitHub Flavored Markdown](/guide/gfm): add strikethrough, tables, task lists and extended autolinks.
- [Markdown output and limitations](/guide/markdown-output): what the Markdown from `serialize` looks like.
- [Extensions](/reference/extensions): the keyboard shortcuts, and the commands for building a toolbar.
