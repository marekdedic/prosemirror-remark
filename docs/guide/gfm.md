# GitHub Flavored Markdown

To support [GitHub Flavored Markdown](https://github.github.com/gfm/) (GFM), use `GFMExtension` instead of `MarkdownExtension`:

```ts
import { GFMExtension } from "prosemirror-remark";
import { ProseMirrorUnified } from "prosemirror-unified";

const pmu = new ProseMirrorUnified([new GFMExtension()]);
```

`GFMExtension` includes everything in `MarkdownExtension`, plus:

| Extension                   | Syntax                                                                      |
| --------------------------- | --------------------------------------------------------------------------- |
| `StrikethroughExtension`    | `~~strikethrough~~`                                                         |
| `TableExtension`            | Tables, with `\|` between cells and a `---` line under the header            |
| `TaskListItemExtension`     | `- [ ] task list items` and `- [x] completed ones`                          |
| `ExtendedAutolinkExtension` | Links without angle brackets, such as `www.example.com` or `https://example.com` |

See [Extensions](/reference/extensions#gfm-extensions) for their input rules and keyboard shortcuts.

## Task list checkboxes

Task list items render a checkbox that users can click to check or uncheck the item. From the keyboard, `ArrowLeft` at the start of the item's text (`ArrowRight` in right-to-left text) moves to the checkbox, and `Space` toggles it. This is done by a node view, so pass `pmu.nodeViews()` to your `EditorView` as shown in [Getting started](/guide/getting-started). Without it, the checkboxes are shown but can't be clicked.

To place the checkbox where the list bullet would be, load the default stylesheet, `prosemirror-remark/style.css`, or write your own rules for the `prosemirror-remark-task-list-item` classes (see [Styling](/guide/getting-started#styling)).

## Tables

Tables load from Markdown, can be edited in place and are written back with their columns lined up. They hold only what GFM can write: one header row, always the first, formatted text and images on a single line in each cell, and an alignment per column. There are no merged cells, line breaks or blocks in cells.

- **`Enter`** moves to the cell below, and **`Tab`** to the next cell, selecting its content. Both add a row in the last one. `Shift-Tab` moves to the previous cell.
- **`ArrowLeft` and `ArrowRight`** at a cell's edge move to the previous or next cell. With `Shift`, the arrow keys select cells.
- **`Backspace` and `Delete`** never join cells. `Backspace` at the start of the first cell selects the table, and a second one deletes it.
- **Selecting** from the text around a table into it selects the whole table. Deleting that selection can join the paragraphs around the table, as for any selection across paragraphs. A selection across cells of one table selects whole cells.
- **Pasting** a table, or a part of one, into a table replaces the content of the cells it lands on, and adds the rows and columns it needs. Anything else pasted into a cell becomes a single line. The caption of a table pasted outside a table becomes a paragraph before it.
- **Tables from other applications,** such as Word, Google Docs or a spreadsheet, are fitted to what GFM can write. The first row becomes the header, merged cells are split into one with the content and empty ones, and blocks in a cell become a single line. A column gets the alignment of its header, or else the one its other cells share. A single cell is pasted as its content, not as a table.
- **Tab-separated text** of two or more lines with the same number of tabs becomes a table. `Mod-Shift-v` keeps it as text. Pasted into a table, even a single line or with `Mod-Shift-v`, it fills the cells.
- **Dragging** cells onto a cell works like pasting them there, and leaves the cells they were moved from empty. Outside a table, they become a new table, or just text if it's a single cell. Text dropped on a cell becomes a single line, while whole blocks, and a selection with a table or a horizontal rule in it, go beside the table. Content dragged from outside the editor is treated the same, except that cells go beside the table.
- **A table at the start or end of the document** gets an empty paragraph next to it, so that the cursor can leave the table. It isn't written to the Markdown. When such a document is loaded into an editable editor, or its read-only editor is made editable, this is a transaction that changes the document right away, kept out of the undo history. If your app tracks unsaved changes, compare the Markdown or ignore that transaction.

To create a table, type its header row, such as `| Name | Price |`, and press `Enter`, or paste one as Markdown. A popover above the table with the selection adds and deletes rows and columns, sets the alignment of columns and deletes the table. Apps can do the same, and create tables, from their own UI with the commands of [`TableExtension`](/reference/extensions#tableextension).

Tables need `pmu.plugins()`, as shown in [Getting started](/guide/getting-started), which also aligns the body cells. For borders and a visible cell selection, load the default stylesheet, `prosemirror-remark/style.css`, or write your own rules for `prosemirror-remark-table` (see [Styling](/guide/getting-started#styling)). Install [`prosemirror-gapcursor`](https://github.com/ProseMirror/prosemirror-gapcursor) to let the cursor go between two tables next to each other.

See [Markdown output and limitations](/guide/markdown-output) for what changes when a table is written.
