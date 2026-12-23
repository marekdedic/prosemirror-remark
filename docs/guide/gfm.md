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

See [Extensions](/reference/extensions#gfm-extensions) for their input rules, keyboard shortcuts and commands.

## Task list checkboxes

Users can click the checkbox of a task list item to check or uncheck it. This is done by a node view, so pass `pmu.nodeViews()` to your `EditorView` as shown in [Getting started](/guide/getting-started). Without it, the checkboxes are shown but can't be clicked.

To place the checkbox where the list bullet would be, load the [default stylesheet](/guide/styling).

## Tables

Tables can hold only what GFM can write: one header row, always the first, an alignment for each column, and formatted text and images on a single line in each cell. There are no merged cells, line breaks or blocks in cells.

Users can **create a table** by typing its header row, such as `| Name | Price |`, and pressing `Enter`, or by pasting one. They can then **edit it** with a popover above the table, which adds, deletes and aligns rows and columns, and move between cells with `Tab`, `Enter` and the arrow keys. To do the same from your own toolbar, use the commands of [`TableExtension`](/reference/extensions#tableextension).

**Pasting** fits the content to what a table can hold:

- A table from another application, such as Word, Google Docs or a spreadsheet, gets its first row as the header, and its merged cells are split.
- Tab-separated text of two or more lines becomes a table. `Mod-Shift-v` keeps it as text.
- Cells pasted into a table replace the cells they land on, adding rows and columns as needed. Anything else pasted into a cell becomes a single line.

**In your app**, tables need:

- `pmu.plugins()`, as shown in [Getting started](/guide/getting-started).
- The [default stylesheet](/guide/styling) or your own CSS, for borders and to make selected cells visible.
- Optionally, [`prosemirror-gapcursor`](https://github.com/ProseMirror/prosemirror-gapcursor), to let the cursor go between two tables next to each other.

A table at the start or end of the document gets an empty paragraph next to it, so that the cursor can leave the table. It isn't written to the Markdown, but it's a [change to the document on load](/guide/markdown-output#changes-on-load).
