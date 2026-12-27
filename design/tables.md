# Design: GFM tables

Status: implemented ([Implementation stages](#implementation-stages))

## Problem

Before stage 1, GFM tables weren't supported ([#275](https://github.com/marekdedic/prosemirror-remark/issues/275)). Table syntax was kept as plain paragraph text, so it survived a round trip but couldn't be edited as a table, and GFM spec example 200 was a known failure.

GFM tables are much narrower than HTML tables:

- Exactly one header row, always the first row.
- Cells hold inline content on a single line. There's no way to write a hard break in a cell.
- No `colspan`, `rowspan` or column widths.
- Alignment per column (`left`, `center`, `right` or none), written in the delimiter row. In mdast, it's `table.align`, one entry per column.
- Body rows may have fewer or more cells than the header: GFM pads short rows with empty cells and ignores extra cells.

## Goals

- Tables load from and serialize to Markdown losslessly, except for cells past the header's width, which GFM doesn't render (decision 14). Tables are written aligned, so they read well as Markdown source.
- **No document the schema allows is one that Markdown can't represent.**
- **No edit changes a table's structure in a way the user didn't ask for,** whether it comes from this package, upstream, ProseMirror's base commands or keys handled by the browser.
- Users can create tables, move between cells, add and remove rows and columns and set column alignment from the keyboard and from a popover, without the app building any UI. Apps can do the same from their own UI.
- Rendering follows `design/custom-ui.md`.

## Non-goals

- Merged cells, column widths and resizing.
- Block content in cells.
- Moving rows and columns, and sorting.
- Changing or removing the header row. Rows can't be added above it, and it can't be deleted except with the whole table.

## Principles

The schema can't hold everything GFM needs: ProseMirror fits invalid content in rather than failing (`tr.insert`, `tr.delete`, `tr.replace` and `replaceSelectionWith` fill in or wrap what's missing, so deleting the header row gives the table a new empty one, and inserting a body row before it splits a new table off), and nothing in a schema keeps a table rectangular. So validity is kept by a few general mechanisms, each in one place, rather than by fixing paths one at a time:

1. **The schema holds what it can** ([Schema](#schema)): one header row first, inline content without hard breaks, no spans, alignment only on header cells.
2. **Tables and cell content are only built by two functions** ([Building tables](#building-tables)), on every path that creates them.
3. **A node is never inserted by fitting it through an isolating node** ([Inserting nodes](#inserting-nodes)).
4. **One normalisation keeps what the schema can't** ([Normalisation](#normalisation)): rectangular tables, a textblock around every table, and selections that don't cross a table's edge or join cells.
5. **In a cell, every structural key goes through one handler** ([Keys in a cell](#keys-in-a-cell)), and is either handled or swallowed, never left to base commands or the browser.
6. **Upstream commands are wrapped, never exposed** ([Commands](#commands)): ours check their own preconditions on one resolved cell rectangle.
7. **One copy of every shared package** ([Dependencies](#dependencies)).

## Design

### Dependencies

- **`prosemirror-tables`** provides `TableMap`, `CellSelection`, the row and column operations and the `tableEditing` plugin.
- **Peers, all on the `external` list in `vite.config.ts`,** at `prosemirror-tables`' own dependency ranges or above: `prosemirror-tables` `^1.8.5`, `prosemirror-model` `^1.25.12` (up from `^1.19.3`; the first version to validate attributes when a node is created, which the [schema](#schema) relies on), `prosemirror-state` `^1.4.4` (up from `^1.4.3`), `prosemirror-transform` `^1.10.5` (new) and `prosemirror-view` `^1.45.0` (new; the alignment decorations need it at runtime, and 1.45.0 is the first version to tell `handlePaste` about a plain-text paste, which linking on paste relies on). A second copy of any of them breaks `instanceof` checks between this package, `prosemirror-tables` and the app, and two copies of `prosemirror-tables` register `CellSelection`'s JSON ID twice and throw. `prosemirror-keymap` isn't a peer: `prosemirror-tables` only uses its stateless `keydownHandler`. The ranges are checked on every `prosemirror-tables` upgrade. The raised minimums apply to every user of the package, so the release notes say so.
- **`micromark-extension-gfm-table`** and **`mdast-util-gfm-table`**, wired through `buildUnifiedExtension()` and bundled, like the other GFM extensions.
- **`get-east-asian-width`**, bundled, for `displayWidth`. `string-width` can't be used: it builds an `Intl.Segmenter` when the module loads and uses `v`-flag regular expressions, both missing in the `browserslist` target.

**`displayWidth`** (`src/table/displayWidth.ts`) is passed to `mdast-util-gfm-table` as `stringLength`, so that columns line up in the Markdown source. Over a string's code points, it counts 0 for control characters (`\p{Cc}`), format characters (`\p{Cf}`, except for the visible Arabic and Kaithi signs) and combining marks (`\p{M}`), 2 for East Asian wide and fullwidth characters, and 1 otherwise. Emoji that are a single character are East Asian wide already. An emoji sequence counts 2 as a whole: a pair of regional indicators, or a character extended by U+FE0F, a skin tone (only after a `\p{So}` symbol) or characters joined with U+200D. Editors, terminals and fonts disagree on emoji widths, so this follows `string-width`. A miscount only misaligns padding, never changes what the Markdown means. Its regexes use only General Category property escapes, which the whole `browserslist` target supports; binary properties such as `\p{Extended_Pictographic}` would stop the package from loading in older Chrome, since the build turns regex literals into `RegExp` calls that run at load, and `es-check` can't see that (see `AGENTS.md`).

### Schema

```text
table              content: table_header_row table_row*    group: block   isolating   tableRole: table
table_header_row   content: table_header+                                               tableRole: row
table_row          content: table_cell+                                                 tableRole: row
table_header       content: table_inline*                  isolating   attrs: colspan, rowspan, align   tableRole: header_cell
table_cell         content: table_inline*                  isolating   attrs: colspan, rowspan          tableRole: cell
```

- **The header row is its own type,** so a table without one, or with two, isn't valid content. `thead`/`tbody` wrapper nodes aren't possible, since `TableMap` takes the table's children as its rows.
- **`table_row` comes after `table_header_row`:** `tableNodeTypes()` keeps the last type per role and creates new rows from it.
- **The table and its cells are `isolating`,** so ProseMirror's base commands don't join, lift or split across cells or the table's edge.
- **`colspan` and `rowspan`** are kept because `TableMap` reads them, default to `1` and `validate` only `1` (checked when a node is created since `prosemirror-model` 1.25.12), so `mergeCells` and anything else that sets a span throws. There's no `colwidth`.
- **`align`** is only on header cells, one per column by construction, and `validate`s `"left"`, `"center"`, `"right"` or `null`.
- **Cells are textblocks with `table_inline*` content.** `table_inline` is a group that every inline node except `hard_break` joins (`text`, `image`, `html_inline`). An app's own inline node isn't allowed in cells unless it joins the group, which the extension reference documents.
- **Our own node specs,** not `tableNodes()`, which adds `colwidth` and reads spans from HTML.

### Extensions

| Extension | mdast | ProseMirror |
|---|---|---|
| `TableExtension` | `table` | `table` |
| `TableHeaderRowExtension` | `tableRow` (the first) | `table_header_row` |
| `TableRowExtension` | `tableRow` (the others) | `table_row` |
| `TableHeaderExtension` | `tableCell` (in the first row) | `table_header` |
| `TableCellExtension` | `tableCell` (in the others) | `table_cell` |

`TableExtension` depends on `ParagraphExtension`, for the paragraphs it adds around tables, and the other four, in this order, and carries the unified wiring and the plugins. `GFMExtension` includes it, configured under the `table` key. `prosemirror-unified` puts node extensions' plugins before mark extensions', so the table's plugins run before `LinkExtension`'s.

### Building tables

- **`toCellContent(schema, content)`** turns any fragment into content that fits `table_inline*`: blocks are flattened to their inline content, textblocks joined with a space, hard breaks and line endings in text (including flattened code) become spaces, and an inline node outside `table_inline` becomes a text node with its `textContent`, keeping marks the cell allows, or is dropped when that's empty (an inline atom). Every path that puts content into a cell uses it: loading Markdown, parsing HTML and paste. Cells are never created with `createAndFill`, which gives nothing when content doesn't fit and would shift the rest of the row.
- **`buildTable(schema, rows, width)`** takes rows of cell contents, makes the first row the header (keeping alignment where its cells have it), pads every row at its end to `width` with empty cells, cuts rows past it, and passes every cell through `toCellContent`. The caller chooses the width: the header's for Markdown, as GFM renders it, and the widest row's for HTML (counting spans, see [Parsing HTML](#parsing-html)) and pasted grids, as a browser renders them. Every path that creates a table uses it: loading Markdown, parsing HTML, pasting a grid outside a table, `insertTable` and the input rule.

### Inserting nodes

Anything that inserts a node checks where it will go before it applies:

- **an inline node** goes where `canReplaceWith` allows it at the selection, or replaces the whole document when all of it is selected;
- **a block node** goes at the selection if that's a block position, or else where the parent of the selection's textblock can hold it, splitting the textblock, but never a textblock that's isolating (a cell) or code (`spec.code`).

When there's no such place, the command doesn't apply, and a paste is left to ProseMirror, which pastes into code as text, except for tables when the clipboard has none ([Paste](#paste)). This covers `insertTable`, the input rule, grid paste, and this package's existing commands:

- **`BreakExtension`** inserts a hard break only where it can go, so not in a cell.
- **`HorizontalRuleExtension`'s `Mod-_`** works as before outside tables, including splitting a paragraph at the caret, and doesn't apply in a cell.

### Loading Markdown

`unistToProseMirrorTest()` can't see a node's parent, and children are converted first, so a row or cell can't tell whether it's in the header. As for HTML blocks (`src/html/blockHTML.ts`), a unified transformer runs after parsing and, for every `table`, marks its first row and that row's cells as the header (`WeakSet`s) and records each header cell's alignment from `table.align` (`WeakMap`). The row and cell extensions pick their node type from the marks, and `TableExtension` builds the table with `buildTable` at the header's width. Cells past it are dropped, as GFM does when rendering, and their text is lost on save, which `docs/guide/markdown-output.md` lists.

In a cell, `\|` is a pipe everywhere. `mdast-util-gfm-table` unescapes it in inline code, and the parser in text and links, but not in inline HTML or autolinks, so a second transformer (`src/table/tableEscapes.ts`) does it there. Otherwise the backslash would become a part of the HTML or the URL on save.

### Writing Markdown

`TableExtension` writes `align` from the header cells and cuts body rows to the header's width, so a non-rectangular table (only possible from outside Markdown, such as JSON) is written as loading would read it. Stringify options go to `gfmTableToMarkdown()`: `tablePipeAlign: true`, `tableCellPadding: true` and `stringLength: displayWidth`.

**Every cell is written so that it reads back as the same cell.** `mdast-util-gfm-table` escapes `|` in text and inline code and writes line endings in text as `&#xA;`. The cell extensions do the rest:

- **Leading and trailing whitespace,** which the parser trims, is written as `&#x20;`, with a backslash right before it doubled, so that it doesn't escape the reference.
- **Inline code:** line endings are written as spaces, as inline code renders them. An odd run of backslashes right before a `|` (`C:\|x`) can't be written in a code span in a table, since `\\|` reads as an escaped backslash and a cell boundary, so such a span is written as escaped text, losing the code mark (decision 12). An even run round-trips as code.
- **Inline HTML** is written raw, so `|` becomes `&#124;` and each line ending, with the whitespace around it, a space. Both mean the same to a browser, except a `|` in an HTML comment and a line ending in an attribute value.
- **A link that would be written as an autolink** (by the same predicate as `mdast-util-to-markdown`'s `formatLinkAsAutolink`, `mailto:` included) and has a `|` in its URL is written in resource form, since the escaped `|` would become `%7C` in an autolink. Other links and images round-trip with `\|`. References are already written as inline links, so labels never reach a cell.

A round-trip test with a table of awkward cell contents pins all of this.

### Tables in tight lists

In a tight list item, no blank line is written between blocks, and tables interact with their neighbours in ways `needsBlankLine` (`src/list/listSpread.ts`) doesn't yet cover:

- A table is only ended by a blank line or another block structure, so a **paragraph, a table or HTML of unknown kind** right after it becomes its rows. HTML of kinds 1–7 starts a block and ends the table.
- A **table right after a container** (blockquote or list) that ends, at any depth, in a paragraph is read as that paragraph's lazy continuation, and after one that ends in a table, as a paragraph.
- A table can interrupt a paragraph, so a **table right after a paragraph** needs nothing, unless every header cell is text that looks like a delimiter (`-`, `:-`). The paragraph would then become the header, if it has as many cells, with the header row as its delimiter row.

So, before every existing branch: when the left block is a table, `needsBlankLine` returns whether the right block is a paragraph, a table, an `html_block` whose `htmlKind` is `undefined` or a heading written as setext (level 1 or 2 with a line break), before which `mdast-util-gfm-table` writes a blank line itself. When the right block is a table and the left block is a container ending in a paragraph or a table, it returns `true`, as it does when the left block is a paragraph and every cell of the table's header looks like a delimiter. Otherwise it falls through, so that the existing `html_block` branch still applies. `mdast-util-to-markdown` doesn't know these cases either, so `TableExtension` registers a `join` function with the same rules, which writes the blank line whatever the list's looseness. A test round-trips every pair of a table and another kind of block, in both orders, in a tight list item.

### DOM contract

```html
<table class="prosemirror-remark-table">
  <tbody>
    <tr><th align="center">…</th><th>…</th></tr>
    <tr><td>…</td><td>…</td></tr>
  </tbody>
</table>
```

- `th` and `td`, and `align` on header cells, as in GFM's HTML. Browsers apply `align` without a stylesheet. No `thead`: `toDOM` can't wrap a run of rows, and `th` carries the meaning for screen readers.
- Body cells get their column's `align` from node decorations of a `TableExtension` plugin. It's display-only, so it needs `pmu.plugins()` and isn't on the clipboard, which is harmless since parsing reads alignment from header cells only.
- No node view.

### Parsing HTML

The `table` element's parse rule builds the whole table with `getContent` and `buildTable`, from the DOM ProseMirror has already parsed into a detached document under its own Trusted Types policy, so this package never parses an HTML string itself. The rule doesn't match a table without any cell (`getAttrs` returns `false`), whose content is then parsed as ordinary content. Nor does it match a table whose only cell is a `td`, unless it has a caption or was copied by ProseMirror: a cell copied from a spreadsheet, or a table that a page only uses for its layout, stands for its content. Our own `toDOM` always renders a `th`, so a one-cell table still round-trips. Otherwise, `getContent`:

- takes the table's own rows (of its `thead`, `tbody` and `tfoot`, and its `tr` children, not a nested table's), in order, the first row of the `thead` or the first row as the header, even if nothing marks it as one: word processors and spreadsheets don't, so it says nothing about the row;
- types each cell by its row, taking a cell's alignment from its `align` attribute or `text-align` style if the value is one of the three, or else from the blocks in it, where Word and Google Docs put it, if those with text agree. A column whose header cell has none gets the alignment that all its body cells with content share;
- removes bold from a header cell whose whole text is bold, since header cells are bold anyway. Not from a table copied by ProseMirror, one nested in a cell, or one pasted into the body of a table, where its first row isn't a header;
- splits `colspan` into `n − 1` empty cells after the cell, where `n` is its `colSpan` DOM property (which browsers keep between 1 and 1000). No row is split past 100 columns, which bounds what a pasted span can make a table grow to, but the cells the table has are all kept, however many. `rowspan` leaves the places it covers in the rows below empty, up to the end of its `thead`, `tbody` or `tfoot`, so that their cells stay in their columns;
- builds the table at the widest row's width, so a ragged table keeps all its cells.

**Marks** on a cell come from its content, but also from the style of the cell (as in Google Sheets), its row and its table, and from what's around the table (`<a>`, `<strong>`), all of which `parseSlice` leaves out, as it only looks inside an element. So the content is parsed in copies of those elements that carry only what the schema's marks have parse rules for. A `th`'s own `font-weight` is left out, since header cells are bold anyway and pages often style it. Captions are parsed the same way.

A `caption` with any content becomes a paragraph before the table, flattened with `toCellContent`. A table pasted into a cell loses it, since with a paragraph before it, it would no longer be a grid ([Paste](#paste)): a rule with the cells as its `context` comes first.

**Text in a block without a rule of its own** (`div`, `section`, …) pasted into a cell is parsed as a paragraph. ProseMirror would put it in the default textblock at the position, which in a row is a cell, so it would replace the cells of the table. A one-cell table that stands for its content is parsed the same way there.

**Rows and cells without a `table` around them** come from ProseMirror's own clipboard: copying part of a table gives a slice of rows, whose HTML is a set of `tr`s that ProseMirror unwraps from their `table` before parsing. So `tr`, `th` and `td` have parse rules too, which apply only where no `table` rule has consumed them. A `tr` whose cells are all `th` is a header row, any other a body row; each cell takes its row's type, header cells take `align` as above, and cell content goes through `toCellContent` (with `getContent`). The pasted rows are then a grid ([Paste](#paste)).

### Normalisation

One plugin, listed before `tableEditing`, keeps three properties that the schema can't, all computed by one function, `normalize(state)`, which returns a transaction that fixes them in this order, or nothing:

1. **Every table is rectangular,** at the header's width (long body rows cut, short rows padded at their end), as loading does. Tables only become non-rectangular from outside, such as JSON, since `buildTable` and every command keep them rectangular. `fixTables` would pad to the widest row, and when only the header is short, at the row's start, shifting every header and alignment; with this first, it finds nothing to fix. Serializing cuts tables the same way, so the Markdown doesn't depend on whether this has run.
2. **There's a textblock outside tables before and after every table:** when the document's first textblock, skipping only empty top-level paragraphs (so empty cells count), is in a table, there's exactly one empty paragraph at the document's start before it: one is added if there's none, and surplus empty paragraphs there are removed. Likewise at the document's end. A selection can then always be widened past a table, and the arrow keys can always leave one. Serializing leaves out every empty paragraph at the document's start and end, so the Markdown is the same with or without them.
3. **No selection crosses a table's edge or joins cells** ([Selections](#selections)).

It runs in `appendTransaction`, for every transaction that changes the document or the selection. When none of the transactions changed the document, its fix isn't an undo step. A state no transaction led to (`EditorState.create` from JSON or with a saved selection, `EditorState.fromJSON`, `view.updateState`) is fixed when an editable editor is created or given a new state, or when a read-only one becomes editable, in a microtask and outside the undo history, as `ListItemExtension` does for lists (`src/utils/fixLoadedDoc.ts`). It can't wait for the first click: the paragraph added before the table would move the table from under the pointer while the button is down, and the click would select another cell. So an app sees a transaction that changes the document right after loading one that starts or ends with a table, though its Markdown stays the same. A state without a view is fixed by its first transaction. While the editor is read-only, a transaction that doesn't change the document only has its selection fixed, so that showing or clicking a document never changes it. Until it's fixed, a broken table's commands don't apply, since `cellRect` resolves nothing in it.

`normalize` is idempotent, so it doesn't fire again on its own output, and its fixes converge when collaborating clients make them concurrently: surplus edge paragraphs are removed, and a row padded twice is cut back to the header's width.

### Selections

Commands, the popover and the keys need to know where the selection is in a table, and each resolves it with one of two helpers:

- **`cellRect(state)`:** the cell of a caret, text selection or inline node selection in a cell; the rectangle of a `CellSelection`; or the first cell of a table selected as a node. Nothing in a non-rectangular table, so `TableMap`'s gaps are never acted on.
- **`inCell(state)`:** the same, except a table selected as a node, which is left to other keymaps as any selected node is.

`normalize` changes every `TextSelection` in one step that doesn't change its own output:

1. **An end in a table the other end isn't in is moved out of it,** away from the other end, to the nearest text position that isn't in any table the other end isn't in, which always exists ([Normalisation](#normalisation)). The anchor moves first, against the head, then the head, against the anchor's new position. "In a table" includes tables nested in list items and blockquotes: the end moves past the table, not past its container.
2. **Both ends in different cells of one table** becomes a `CellSelection` from the anchor's cell to the head's.

A read-only document may have no text before its first table or after its last one, as it gets no edge paragraphs. An end that then has nowhere to go stays where it is.

So a selection dragged, `Shift`-clicked or extended into a table takes in the whole table, as in word processors, and deleting, typing over, copying or cutting it acts on whole tables. Running before `tableEditing` also keeps its own normalisation, which collapses a selection ending at a cell's start, from seeing one it would collapse.

- **The rule depends only on the new selection.** During a mouse drag, ProseMirror delays writing the selection to the DOM, so the next `mousemove` can read the head inside the table again, and a rule that looked at the previous selection would flicker.
- **A mouse drag that starts in a cell and leaves the table** takes in the whole table and the text up to the pointer, as in Google Docs ([#1339](https://github.com/marekdedic/prosemirror-remark/issues/1339)). `prosemirror-tables` handles the drag while the pointer is over its table, keeping a `CellSelection`, but leaves the selection unchanged while it's outside. A plugin listed after `tableEditing` (`src/table/tableDrag.ts`) adds its own `mousemove` listener after upstream's, so that it runs after it, and while the pointer is outside the table, sets a `TextSelection` from the start cell to the pointer, which normalisation widens. Back over the table, upstream's drag, which lasts until `mouseup`, sets a `CellSelection` again. "Over the table" is decided as upstream does, so a pointer beside a row is over that row's cells. Past the editor's top or bottom, the pointer is at the document's start or end. A `Shift`-drag from a cell is left to upstream.
- **Shrinking with the keyboard** is done by the `Shift`-arrow keys, also by word or paragraph, and `Shift-PageUp`/`PageDown` ([Keys](#keys-in-a-cell)), so a selection never shrinks into a cell.
- **The paragraphs around a widened table can join.** A widened end before a table sits at the end of the paragraph before it, so deleting the selection joins that paragraph with the rest of the one after the table, as for any selection across paragraphs. That's accepted.

### Keys in a cell

Keys in a cell go through **one handler, `handleTableKey(view, event)`,** the table plugin's `handleKeyDown`, which acts only when the view is editable, no composition is in progress (`event.isComposing`, `keyCode` 229 or `view.composing`) and `inCell(state)`. A key it handles is cancelled.

- **It runs after every extension's keymap and before `baseKeymap`.** That's also the only route for the synthetic `Enter` and `Backspace` that ProseMirror creates from DOM changes on Android and iOS, so no earlier handler is needed. A test pins that none of this package's keymaps acts on `Enter`, `Backspace` or `Delete` in a cell. An app's own keymap listed before `pmu.plugins()` sees the keys first, so apps can override table keys, and `Mod-Enter` can still submit a form.
- **`Enter` on a selected image opens the image editor,** in a cell as elsewhere, since that's a DOM `keydown` handler, which runs before any plugin. With the image editor off, it moves to the cell below.
- **Input without a key event** is covered by [DOM changes](#dom-changes).

| Where | Key | Does | Stage |
|---|---|---|---|
| a cell | `Enter` | puts the caret at the end of the cell below. In the last row, adds a body row first. With a `CellSelection`, applies to the head cell | 1 |
| a cell | `Enter` with any modifiers | nothing | 1 |
| a cell's start, empty selection | `Backspace` with any modifiers, macOS `Ctrl-h` | nothing; in the first cell, plain `Backspace` selects the table (stage 2), and a second one deletes it | 1 |
| a cell's end, empty selection | `Delete` with any modifiers, macOS `Ctrl-d`, `Ctrl-k`, `Ctrl-Alt-Backspace` | nothing. macOS `Alt-d` isn't handled, as it types a character where there's nothing to delete | 1 |
| an inline node selected in a cell | `Backspace`, `Delete` | deletes the node | 1 |
| an inline node or cells selected | `Shift-Delete`, except on macOS | not handled, as the browser cuts on it | 1 |
| a cell | `Tab` | selects the next cell's content, in reading order. In the last cell, adds a body row and moves to its first cell. With a `CellSelection`, applies to the head cell | 2 |
| a cell | `Shift-Tab` | selects the previous cell's content. Not handled in the first cell, so focus leaves the editor | 2 |
| a cell | `Tab` with `Alt`, `Ctrl` or `Meta` | not handled | 2 |
| a cell's edge, empty selection | `Left`, `Right` | move to the neighbouring cell in reading order (the previous one's end or the next one's start). Not handled in the first or last cell, so that leaving the table is left to others | 2 |
| a cell, empty selection | `Up`, `Down` | not handled | 2 |
| cells selected | arrow keys | collapse to the head cell, at its start for `Left` and `Up` (`Right` in right-to-left text) and its end otherwise | 2 |
| a cell's edge, or cells selected | `Shift`-arrow keys | start a `CellSelection` from the head's cell to its neighbour, or extend one. At the table's edge, nothing | 2 |
| a cell | arrow keys with `Alt`, `Ctrl` or `Meta` | not handled | 2 |
| just past a table | `Shift`-arrow towards it, also with `Ctrl` (macOS `Alt`) | moves the head to before the table and any adjacent ones (handled outside `inCell`). Whether the head is at its textblock's edge is checked with the selection collapsed to it, since `endOfTextblock` looks at the selection's start for `up` and its end for `down` | 1 |
| just past a table | `Shift-PageUp`, `Shift-PageDown` towards it, when that shrinks the selection | the same | 1 |

Swallowing matters at a cell's edge because isolating cells make every base command return `false` there, and the browser's own deletion or line break would then merge or split cells in the DOM. A non-empty selection is deleted as usual, since `deleteSelection` keeps cells and normalisation keeps text selections inside one cell.

- **Arrow keys** are our own, since upstream's `atEndOfCell` looks for the cell from the textblock's parent and never finds a cell that's a textblock itself (worth fixing upstream). The edge is found with `view.endOfTextblock()`, for `Shift` with the selection collapsed to its head, as past a table. `Left` and `Right` follow the text's direction. `Up` and `Down` from a caret, and every key leaving the table, are left to ProseMirror, the browser and plugins such as `prosemirror-gapcursor`, so that they behave as around any other block: the browser keeps the caret's horizontal position and scrolls (`posAtCoords` can't, as it finds nothing off-screen), ProseMirror selects an atom such as a horizontal rule, and a gap cursor between two tables can be reached wherever its plugin is listed. They reuse upstream's `CellSelection`. `prosemirror-gapcursor` is recommended alongside. Rows set `allowGapCursor: false`, since it would otherwise go between two cells, where typing adds a cell and normalisation then cuts the row's last one.
- **`Delete` before a quote or a list with a table first in it** is left to ProseMirror, which selects the quote or list, and from an empty textblock also deletes the textblock. For a one-cell table, this needs `prosemirror-commands` 1.7.3: earlier versions move the cell's content out and delete the rest ([ProseMirror#1657](https://code.haverbeke.berlin/prosemirror/prosemirror/issues/1657)).
- **`Backspace` in a paragraph right after a table** keeps ProseMirror's behaviour with an isolating table: an empty paragraph is deleted, otherwise the table is selected.
- **List items' `Tab` and `Shift-Tab`** would sink or lift a whole item around a table when the table doesn't handle them (`Shift-Tab` in the first cell, a table selected as a node), so they don't apply when the selection is in a table or is a node selection of one, checked by `tableRole`, so that list extensions don't depend on table extensions.
- **Block input rules** need a paragraph, or a wrapping a row can't hold, so they don't apply in a cell. Tests pin it.

### DOM changes

Input that no key event reports changes the DOM, which ProseMirror reads back: an Android keyboard deleting a word, autocorrect, an input method's composition, or input whose `keydown` has the `keyCode` 229. Isolating cells don't stop that, so it could merge, split or change several cells, and ProseMirror applies what it reads, or takes it for `Enter` or `Backspace`, which `handleTableKey` then runs, adding a row where text was deleted. During a composition, it doesn't send synthetic keys at all, so even a plain merge gets through. Normalisation would keep the table rectangular, but text would move between cells or be lost.

- **The table plugin's `domParser` prop judges each change as it's read.** ProseMirror parses a DOM change with it, passing the position it reads from as `context`, and parses nothing else with `parse()` (pasted HTML goes through `parseSlice()`). The change is the difference between what the DOM holds and the content it replaces, which ends where the node after the read range starts (`view.posAtDOM()` with a positive bias, as that node is untouched). It's public API only, as is the rest.
- **A change with an end in a table is ignored unless it's within one cell,** before and after, as found from the nearest cell around each end, so that a change in an inline node with its own content in a cell isn't ignored. Ignored, it's parsed as the content it replaces, so ProseMirror sees no change, dispatches nothing and redraws the DOM (after a composition ends, if one is in progress). The selection read from the DOM is dropped with it.
- **Synthetic keys sent while an ignored change is read are swallowed** by `handleTableKey`. On Android, ProseMirror takes any block element added to the DOM for `Enter` even when there's no change, so autocorrect re-creating a cell would otherwise move to the cell below or add a row. ProseMirror sends these keys synchronously after parsing and then redraws the DOM, so the ignored change is remembered until the plugin view is updated or the next microtask. Only synthetic keys, plain events without `getModifierState`, are swallowed, since ProseMirror reads pending changes right before handling a real key.
- **Whole tables inside a change are let through,** removed or added as a whole, as `deleteSelection` does, so deleting a selection widened over tables works without a key event too. Since the diff descends into nodes with the same markup, a removed table next to another one is compared with it cell by cell, so a change that looks unsafe is compared again child by child, without descending, and let through if it then only removes tables. A table in what replaces them would mean a change across a table's edge.
- **A change within one cell is read as before,** including a line break that ProseMirror takes for `Enter`. A split cell is ignored like any other change across cells, also on Android.
- **An editor nested in another one's node view** may share its plugins, so the change is compared in the innermost view that holds the changed DOM.
- **Not covered:** an app that sets its own `domParser` on the view, which takes precedence over a plugin's. Keymaps and input rules that run before the table plugin (`prosemirror-unified` puts every extension's keymap first) still get the synthetic key, which matters when an ignored change crosses a table's edge with the caret outside the table, as a list item's `Enter` would split it; ProseMirror sent that key before this guard too, for a change that deletes. Whole tables removed together with a change elsewhere in a container that still holds a table, read as one change above that container, are ignored, as what's left looks like a changed table; ProseMirror's own diff, which also descends into nodes with the same markup, would apply it as an emptied table rather than a removed one anyway. Whether a keyboard gets confused when its input is ignored isn't tested on devices.

### Paste

The table's plugin, listed before `tableEditing`, handles paste in two steps.

**Classify the slice,** as upstream's `pastedCells` does: while the slice is open on both sides, a single top-level table is unwrapped, then a single row, then a single cell, and a single paragraph (only a paragraph) is unwrapped to its inline content. When the target is in a table, blank paragraphs around a single table are dropped first, since a selection over a table takes in the edges of the paragraphs around it. If rows or cells remain, it's a **grid**, padded to a rectangle; a closed table is a grid too, however it was copied. ProseMirror opens every pasted slice except at isolating nodes, so plain text such as `**bold**` or a URL arrives as an open paragraph and unwraps to inline content, `# Title` stays an open heading, and a Markdown table stays a closed table. Text copied from inside one cell unwraps to inline content, so it's not a grid, while a cell copied from a one-cell `CellSelection` is closed and stays a 1×1 grid.

**Plain text** is parsed by `prosemirror-unified`'s `clipboardTextParser` as anywhere else, with its rules (plain-text pastes and text inside inline code stay literal). When the target is in a table, the clipboard has no `text/html` and the parsed slice is neither a grid nor fits `table_inline*`, the clipboard's `text/plain` is used literally instead, line endings as spaces, since flattening it would drop its syntax (`# Title`, `---`). So a Markdown table pasted as text is still a grid, and `**bold**` is still bold.

**Tab-separated text** is read before that, by the table plugin's own `clipboardTextParser` (`src/table/tabSeparated.ts`), as a table whose cells are literal text. It has to have the same number of tabs, at least one, on every line. Outside a table, it needs at least two lines, and a plain-text paste stays text. In a table, a single line is enough, read as a row, and a plain-text paste fills cells too, as in a spreadsheet. A cell in quotes with a tab or a line ending in it is read as spreadsheets write it. Left as text are lines that all start with a tab (indented text), all contain a `|` (a Markdown table) or all start with a list marker, and anything pasted into inline code.

**Act by the selection:**

| Slice | Target | Result |
|---|---|---|
| grid | `inCell`, or a `CellSelection` | each target cell's **content** is replaced with that of the pasted cell landing on it (`toCellContent`); cells keep their types and alignment. Over a larger `CellSelection`, the grid repeats to fill it, and a grid larger than it is pasted whole from its top-left cell (the pasted area is the larger of the two in each direction). A grid sticking out past the table grows it (header cells without alignment, body rows). The pasted area is selected |
| fits `table_inline*` with no line ending in its text | `inCell`, not a `CellSelection` | left to ProseMirror and later handlers (`false`), so a URL pasted over text still becomes a link |
| anything else | `inCell` | flattened with `toCellContent` into every selected cell |
| empty (such as an image file) | a `CellSelection` | nothing, since upstream would replace the cells with empty ones |
| grid | outside any table, or a table selected as a node (which it replaces) | built with `buildTable` at the widest row's width and inserted as a closed table where a block can go |
| anything with a table in it | a code block, when the clipboard has no plain text | pasted as text, with tabs between cells and a line for each row or block, split at hard breaks, since ProseMirror would split the code block. The empty edges of the paragraphs around a table, which a selection over it takes in, put it on its own lines, without adding a blank line where the code already has a line ending. With plain text in the clipboard, ProseMirror pastes that |
| anything from a table with something that text would lose, such as an image or a horizontal rule | a code block, when the clipboard has no plain text | inserted beside the code block, on the side nearer to the caret, as with drops, except that a single cell is a table: ProseMirror would split the code block around the table that even an image copied from inside a cell is wrapped in |
| text from inside one cell | outside any table, where the selection isn't in a textblock (the whole document or a block is selected) | pasted as if copied from a paragraph in the table's place, since ProseMirror would keep the table around it |
| anything else | outside any table, or a table selected as a node | left to ProseMirror |

**Cut** is left to ProseMirror, which empties the selected cells but leaves a caret in the last selected one. The plugin's `appendTransaction` (`src/table/tableCut.ts`) selects the cells again, as `Backspace` leaves them, so that pasting them straight back restores the table.

### Drops

Left to itself, ProseMirror inserts dropped cells between those of the table, where normalisation cuts the ones sticking out, and splits the table around content that doesn't fit in a cell, losing text either way. The table plugin's `handleDrop` (`src/table/tableDrop.ts`) handles content dragged within the editor and from outside it. It classifies the slice as for paste and acts by where it's dropped ([#1341](https://github.com/marekdedic/prosemirror-remark/issues/1341)):

| Slice | Dropped on | Result |
|---|---|---|
| moved | itself, when a table is involved | nothing |
| a whole node (a table, a heading, an image) | anywhere | left to ProseMirror, which drops it at the nearest place it fits: a block beside the table, an image in the cell |
| anything with a table in it | a cell | inserted beside the table, on the side nearer to the drop, since flattening a table would lose its structure |
| fits `table_inline*` with no line ending in its text | a cell | left to ProseMirror, except text from a cell of a table in a quote or a list, which comes wrapped in them and is inserted as inline content |
| grid | a cell | pasted from that cell on, as with paste |
| anything else | a cell | flattened with `toCellContent` at the drop position |
| a single cell | outside any table | its text, unlike paste, which makes a table, placed as ProseMirror places other text: above or below a list at its ends, splitting it between items |
| grid | a textblock or between blocks | a new table beside the textblock, as a table dropped as a node, while paste splits it |
| anything with a table in it, or a grid | a code block | text, as with paste |
| anything from a table with something that text would lose, such as an image or a horizontal rule | a code block | inserted beside the code block: cells as a table, a single cell or text from inside one as a paragraph, anything else as it is |
| blocks with something that a cell would lose, such as a horizontal rule or block HTML | a cell | inserted beside the table |
| text from inside one cell | between blocks | a paragraph |
| anything else | outside any table | left to ProseMirror |

A drop between the cells or rows of a table is taken as one at the start of the next cell, or at the end of the last cell when it's at a row's or the table's end. ProseMirror would still use the original position, so inline content is then inserted here too, and selected as ProseMirror would: as a node if a single whole node, such as an image, was dropped, and as text otherwise.

Content inserted beside the target keeps the lists and quotes its start was in, with the paragraph a task list item needs added when the selection started in a list inside it. ProseMirror would take the first block out of them. Blocks at the ends that the selection only touched, without any of their content, are left out. Inserted blocks without a textblock in them, such as a horizontal rule or block HTML, are selected as a node, the last one if there are several, since a text selection would end up in the text around them ([#1402](https://github.com/marekdedic/prosemirror-remark/issues/1402)).

A move deletes its source in the same transaction, which leaves cells empty, as cut does. When there's nothing to insert or no place for it, nothing is deleted either. The source is the selection, or `view.dragging.node` for a node dragged without being selected, which ProseMirror's types leave out.

**Content from outside the editor** (`view.dragging` is null) follows the same rules, with nothing to delete. Plain text without a table in it that doesn't fit in a cell is inserted literally, as with paste, so a rule written as `---` stays in the cell. So is a single line with tabs, while more lines of tab-separated text are a table and go beside the one they're dropped on. ProseMirror parses HTML for the position it's dropped at, and between the cells of a row, it would put the text of a table with a single cell, or of an element without a parse rule such as a `div`, in cells of its own, split at line breaks, which in the header row become whole tables. The parse rules that make these paragraphs in a cell (`src/table/tableDOM.ts`) apply there too. Cells without a table around them are still parsed as cells, and are taken as paragraphs when dropped.

### Commands

```ts
export function insertTable(options?: { columns?: number; rows?: number }): Command;
export function addTableRowBefore(): Command;
export function addTableRowAfter(): Command;
export function addTableColumnBefore(): Command;
export function addTableColumnAfter(): Command;
export function deleteTableRow(): Command;
export function deleteTableColumn(): Command;
export function deleteTable(): Command;
export function setTableColumnAlign(align: "left" | "center" | "right" | null): Command;
export function openTableEditor(): Command;
```

Every command except `insertTable` works on `cellRect(state)` and doesn't apply without one. Each checks its own preconditions on the rectangle, the same with and without `dispatch`, and only then runs the operation. Rows are added and removed and columns removed by upstream's `addRow`, `removeRow` and `removeColumn`, given a `TableRect` built from the rectangle, rather than by its commands, whose `selectedRect` would find no cell or the last one in a table selected as a node:

- **`insertTable`:** `columns` (default 3) is an integer of at least 1, `rows` (default 2) an integer of at least 0. Builds the table with `buildTable` and inserts it as in [Inserting nodes](#inserting-nodes), replacing an empty paragraph the caret is in, with the caret in the first header cell. Doesn't apply in a table or code block.
- **`addTableRowBefore`, `deleteTableRow`:** don't apply when the rectangle includes the header row. Deleting every body row leaves a header-only table, which is valid GFM.
- **`deleteTableRow`, `deleteTableColumn`:** put the caret at the end of the cell that takes the place of the head's cell (in the head's column, the first row or column after the deleted ones, or the last one when there's none), since a mapped caret would leave the table from its last row. A table selected as a node stays selected.
- **`addTableColumnBefore`/`After`:** add a header cell without alignment and body cells, built by the command itself, since upstream inserts a body cell into the header row of a header-only table.
- **`deleteTableColumn`:** doesn't apply when the rectangle covers every column.
- **`setTableColumnAlign`:** sets the alignment of every column in the rectangle. When nothing would change, it applies but dispatches nothing.
- **`openTableEditor`:** focuses the popover's first enabled control. Doesn't apply when the popover is off or the editor isn't editable.

The names carry `Table` to avoid clashing with `prosemirror-tables`' exports. Upstream commands aren't re-exported, and the extension reference warns that `addRowBefore`, `deleteRow` and `addColumnBefore`/`After` restructure the header row without failing. `toggleHeader*` and `mergeCells` throw on our schema. `tableEditing` is included as `tableEditing({ allowTableNodeSelection: true })`.

### Input rule

`Enter` at the end of a paragraph whose whole text is one line of the form `| a | b |`, with any whitespace around it, replaces it with a table built by `buildTable`: header cells from the text between the pipes, trimmed, with their marks, and one empty body row, with the caret in the first body cell.

- The line must start and end with two different pipes that aren't code or escaped, with only whitespace that isn't in inline code before and after them, and is split only at such pipes. A pipe escaped with a backslash is text as well, and the backslash is left out, while in `\\|` the backslash is escaped and the pipe isn't. Other backslashes are kept as they are, like in any typed text. `||` gives one empty header cell. A paragraph with a hard break doesn't match.
- It's an `EnterInputRule` without `inCodeMark: false`, which would skip any line with inline code. It builds its own transaction with the checks of `replaceParagraphOnEnter` (start of a paragraph, `Enter` at its end, the parent can hold a table), so it never applies in a cell. It applies in a list item, whose first block can be a table. Text input that ends in a line break, such as from an IME, runs it too, but it applies only to the line break alone, since the paragraph doesn't have the rest of the text yet.

### Popover

A popover above the table with the selection, built on `EditorPopover` like the link and image popovers, and a control in the sense of `design/custom-ui.md`.

```html
<div class="prosemirror-remark-table-editor" role="group" aria-label="Table">
  <span class="prosemirror-remark-table-editor-row" role="group" aria-labelledby="…">
    <span class="prosemirror-remark-table-editor-row-label" id="…">Row:</span>
    <button type="button" class="prosemirror-remark-table-editor-row-add-above" aria-label="Add row above">Add above</button>
    <button type="button" class="prosemirror-remark-table-editor-row-add-below" aria-label="Add row below">Add below</button>
    <button type="button" class="prosemirror-remark-table-editor-row-delete" aria-label="Delete row">Delete</button>
  </span>
  <span class="prosemirror-remark-table-editor-column" role="group" aria-labelledby="…">
    <span class="prosemirror-remark-table-editor-column-label" id="…">Column:</span>
    <button type="button" class="prosemirror-remark-table-editor-column-add-left" aria-label="Add column left">Add left</button>
    <button type="button" class="prosemirror-remark-table-editor-column-add-right" aria-label="Add column right">Add right</button>
    <button type="button" class="prosemirror-remark-table-editor-column-delete" aria-label="Delete column">Delete</button>
  </span>
  <span class="prosemirror-remark-table-editor-align" role="group" aria-labelledby="…">
    <span class="prosemirror-remark-table-editor-align-label" id="…">Align:</span>
    <button type="button" aria-label="Align none" aria-pressed="true">None</button>
    <button type="button" aria-label="Align left" aria-pressed="false">Left</button>
    <button type="button" aria-label="Align center" aria-pressed="false">Center</button>
    <button type="button" aria-label="Align right" aria-pressed="false">Right</button>
  </span>
  <button type="button" class="prosemirror-remark-table-editor-delete">Delete table</button>
</div>
```

- **Shown** while the editor has the focus, is editable and `cellRect` resolves, without taking the focus; **hidden** under the same rules as the link popover. **Placed** above the table, at its start edge, with `positionPopover`. Where there's no room above it, it goes below the table, since below the table's top edge would cover the header row, and where the table's bottom is out of sight too, at the top of the visible area, over the table, or just below the line with the selection's head (or the head cell of selected cells) where it would cover that line. In an editor that scrolls itself, an edge scrolled out of the editor counts as out of sight, so the popover never floats outside the editor next to a hidden edge. Not above a cell: the link and image popovers go above a link or an image in a cell, and both can show at the same time, so the table popover stays clear of the table's content. A link or image in the table's first row is the exception: its popover goes just above it, where the table popover is, so the two would overlap. In a narrow editor, where the table popover wraps, that can happen in the second row too. They're stacked instead, see `design/popover-stacking.md`. So in a long table scrolled past its top, the popover stays at the top of the visible area, until the whole table is out of sight.
- **Buttons** run the commands and are `disabled` where they don't apply. Each click is one transaction and doesn't take the focus from the editor. From the keyboard, the focus stays on the button; if it has become disabled, the focus moves to the next enabled control, or the previous one, since the browser would otherwise move it to the page's body and hide the popover. After "Delete table", the focus returns to the editor.
- **Columns are left and right on screen,** following the table's computed direction. Alignment is physical in GFM, so its buttons are left and right in any direction. They're toggle buttons with `aria-pressed`; over columns with different alignments, none is pressed.
- **Keys:** `Tab` and `Shift-Tab` move between controls, `Escape` returns the focus to the editor with its selection. No key is bound to `openTableEditor`, as for `openImageEditor`.
- **Groups:** the buttons for rows, for columns and for alignment are each a group with a visible label (`Row:`, `Column:`, `Align:`), which names it through `aria-labelledby`, with an `id` from a counter. A label translated to `""` is left out and the group gets an `aria-label` from its `…AriaLabel` text instead, as for fields. Groups wrap as a whole, and the stylesheet ends each with a divider.
- **Short button texts** (`Add above`, `Delete`, `Add left`) read as a phrase with their group's label. Each such button's `aria-label` is its full name (`Add row above`), as the same short text is in several groups ("Delete", "Left", "Right") and a screen reader's list of buttons drops the groups. Each full name contains the visible text's words, so voice control users can say what they see.
- **Texts** from `texts`: `tableEditor`; the group labels `tableRow`, `tableColumn` and `tableAlign`, each with an `…AriaLabel`; the buttons `tableRowAddAbove`, `tableRowAddBelow`, `tableRowDelete`, `tableColumnAddLeft`, `tableColumnAddRight`, `tableColumnDelete`, `tableAlignNone`, `tableAlignLeft`, `tableAlignCenter` and `tableAlignRight`, each with an `…AriaLabel` for its full name; and `tableDelete`.
- **Turning it off:** `new GFMExtension({ table: { editor: false } })` drops the popover plugin and keeps everything else, as for links and images.

### Default stylesheet

`style.css` gets borders and padding on cells (`border-collapse: collapse`) in the translucent grey of the code block's tab, so it works on light and dark pages; a slightly darker background on `th`; the selected-cell overlay for `prosemirror-tables`' `selectedCell` class (`.prosemirror-remark-table .selectedCell::after`, with `position: relative` on cells); and the popover, styled like the link popover, with its group labels dimmed like the link popover's field labels and a divider after each group. `prosemirror-tables/style/tables.css` isn't used: it's mostly for column resizing, gives every column the same width and has no borders.

## Implementation stages

Each stage is a PR and leaves the package consistent. `GFMExtension` includes tables from the first stage.

1. **Tables as content, safe to edit:** dependencies and `displayWidth`, leaving out empty paragraphs at the document's start and end when serializing (which today are written as blank lines), the schema and extensions, `buildTable` and `toCellContent`, inserting nodes (with the `BreakExtension` and `HorizontalRuleExtension` changes), loading and writing Markdown, tight lists, the DOM contract and HTML parsing, normalisation and selections, the key handler with the stage-1 keys, the list item and `Shift`-arrow-past-a-table keys, the alignment decorations, `tableEditing`, paste, the stylesheet, and the docs (`docs/guide/gfm.md`, `docs/guide/markdown-output.md`, `docs/reference/extensions.md`, and the "Applying the design" section of `design/custom-ui.md`). Spec example 200 leaves the known failures. Everything that keeps structure safe is in this stage, because users press those keys and make those selections anyway.
2. **Keyboard navigation:** the stage-2 keys.
3. **Commands and the input rule,** except `openTableEditor`.
4. **The popover,** with `openTableEditor`, the texts and `editor: false`.

## Testing

- **Building:** `toCellContent` with blocks, hard breaks, an app's own inline node and an inline atom; `buildTable` padding and cutting at a given width.
- **Inserting nodes:** `insertTable`, `Mod-_` and the hard break in an empty paragraph, mid-paragraph, at a paragraph's end and in a cell.
- **Markdown:** alignment in every combination, a header-only table, short and long rows, and the round-trip table of awkward cell contents: `|` in text and inline code, inline code with one, two and three backslashes before `|` and with a line ending, leading and trailing spaces, a cell of spaces, `-` and `:-:` as text, line endings in text, inline HTML with `|` and line endings, `<br>`, links and images with `|`, an autolink-style and a `mailto:` link with `|`, CJK and emoji for padding.
- **`displayWidth`:** ASCII, CJK, fullwidth forms, combining marks, control and format characters, and each kind of emoji sequence.
- **Tight lists:** every pair of a table and another kind of block, in both orders, including HTML of each kind and of unknown kind after a table, round-trips, and the list becomes loose only where needed.
- **Schema:** `tableNodeTypes(schema).row` is `table_row`; every inline node of the bundles except `hard_break` is in `table_inline`; `mergeCells` and `toggleHeaderRow` throw; the documents raw upstream `addRowBefore`, `deleteRow` and header-only `addColumnBefore`/`After` produce, so a change upstream shows up.
- **HTML:** our `toDOM` output round-trips; no `thead`, `td` in the header and `th` in the body; `colspan` of `0`, `abc`, `2` and `1000`; spans in every row (`a | b(2)` over `c(2) | d` gives three columns); a table wider than 100 columns by its spans and by its cells; a caption; a table with no cells; part of a table copied in the editor (a slice of `tr`s) pasted into another table and outside one; a ragged table; `rowspan`, also with `colspan`, over a row without cells and at the end of a section; alignment from blocks in cells and from body cells; a header cell with all or a part of it bold; a table with a single cell; a nested table; marks from the style of a cell, a row, a table and a caption and from around a table; pasting with Trusted Types enforced (in Chromium).
- **Serializing:** empty paragraphs at the document's start and end write nothing (`p(), p("a"), p()` gives `a`).
- **Normalisation:** a JSON table with long and short rows, a document starting or ending with a table, with a table of only empty cells, or with a list ending in one, or with several empty paragraphs before such a table (as two collaborating clients would leave it), and a selection across a table's edge are fixed by the first transaction, and without one when an editor is created, given a new state or made editable; the Markdown is the same before and after; `cellRect` resolves nothing in a non-rectangular table; and `normalize` run on its own output changes nothing, for every case in this list and under Selections.
- **Selections:** from before and after a table into it, by drag, `Shift`-click and `Shift`-arrows, then deleting, typing over and cutting; a drag-like sequence alternating between a cell and past the table; a mouse drag from a cell out of the table, down, up, past the editor's top and bottom, back into it and out again, beside it, and released; between two tables; adjacent tables; tables at the document's edges and in list items; across cells of one table; `Shift`-arrows shrinking; the paragraphs joining.
- **Keys:** every row of the keys table, including synthetic `Enter` and `Backspace` as ProseMirror sends them on mobile; nothing acts in a read-only editor, during composition or with the table selected as a node; none of this package's keymaps acts on `Enter`, `Backspace` or `Delete` in a cell; an app keymap before `pmu.plugins()` gets `Mod-Enter` in a cell; `Backspace` after a table; `Delete` before a one-cell table in a quote or list; list `Tab` and `Shift-Tab` in a table; block input rules in a cell. Vertical arrow keys in Chromium, since jsdom can't compute `endOfTextblock`.
- **DOM changes:** made to the cells' DOM and read by ProseMirror's own observer, outside and during a composition: merging two cells at the caret and away from it, merging and deleting a word, deleting and replacing text in two cells, splitting a cell, deleting text in two rows and across each of the table's edges, all ignored with the DOM redrawn; a change within one cell, emptying a cell, a change outside the table and deleting a whole table and either of two adjacent tables, all applied. A selection kept when an ignored change rewrites its text with the same value; a change in an inline node with its own content in a cell applied; the innermost of nested editors found; a real key pressed right after an ignored change handled; a cell that Safari replaces with a `br` when deleting its last character read as emptied, which ProseMirror's parser does by making room for the ignored `br`. In an Android user agent, which runs ProseMirror's Android code: a block added in a cell taken for `Enter`; a merge, a split cell and a cell added with text in two cells ignored, without moving the caret.
- **Paste:** every row of the paste table, including a word copied from a cell pasted mid-text in another cell, a one-cell `CellSelection` copied, a URL over text in a cell, an image node-selected in a cell, plain text `**bold**`, two lines of text into a cell, a grid pasted into a code block, with and without plain text in the clipboard, an image from inside a cell and tables with an image into a code block, a table with the edges of the paragraphs around it pasted at every kind of position in a code block, `# Title`, `---` and a Markdown table into a cell, `Ctrl-Shift-V` and a paste inside inline code in a cell, a whole table as HTML with and without slice context and as a node, rows outside a table, a table pasted over a table selected as a node (replacing it), a grid growing the table or repeated over a larger `CellSelection`, cells cut and pasted back, selected in either direction, `div`s into a cell, and tab-separated text in and outside a table, with what stays text.
- **Drops:** every row of the drops table, as a move and as a copy; a grid growing the table by rows and columns; header cells onto body cells; into another table; between top-level blocks and at the document's edges; onto a task list item; between rows and at the ends of a row and of the table, for text, an image, a block and cells; text from a cell of a table in a quote; an image and a horizontal rule from a table onto a code block, and in blocks onto a cell; block HTML onto a cell; blocks starting in a list or a quote, beside a table and a code block; blocks at the ends only touched by the selection; a table with the edges of the paragraphs around it at every kind of position in a code block; a single cell at the start and end of a list and between its items; an empty cell; an unselected image; every kind of content from outside the editor, as HTML and as text; undo.
- **Input rule:** matches; no leading or trailing pipe; `|` alone; `||`; pipes in inline code; a leading or trailing pipe in inline code; escaped pipes, also as the last one and after an escaped backslash; a hard break; `Enter` mid-line; in a cell.
- **Commands:** each in the header row, in body rows, with a `CellSelection`, with a node-selected table, in a header-only table and outside a table, with and without `dispatch`; `insertTable` with `0`, negative and fractional sizes.
- **Popover:** placed above the table, not overlapping the link popover for a link in a body row (in Chromium); showing and hiding, disabled buttons and the focus moving off them, `aria-pressed`, each button, a right-to-left table, a node-selected table, `Escape`, "Delete table", `editor: false`.
- **Bundles:** `GFMExtension` parses and serializes tables, and spec example 200 passes.

## Decisions

1. **`prosemirror-tables` with our own node specs,** restricted to what GFM can hold, rather than writing cell selection and table commands from scratch.
2. **The schema enforces the header row** with a separate row type. Upstream commands that would restructure it are wrapped, not trusted.
3. **Alignment is stored only on header cells,** with decorations on body cells.
4. **Cells are `table_inline*` textblocks,** without hard breaks.
5. **Validity is kept by a few mechanisms, each in one place:** `buildTable` and `toCellContent`, inserting nodes, `normalize`, `handleTableKey`, the DOM parser, and `cellRect`. Paste and drops share the classification of a slice and the filling of cells (`src/table/tableSlice.ts`).
6. **A transformer marks the header** when loading Markdown, as for HTML blocks.
7. **Tables are written aligned,** with our own `displayWidth` on `get-east-asian-width`, since `string-width` doesn't run in the whole browser target.
8. **The header row is fixed.**
9. **Paste and drops replace cell content, not cells.** Unlike paste, a drop puts whole blocks beside the table rather than flattening them, as dragging a block is moving it.
10. **`Enter` moves to the cell below, and `Tab` in the last cell adds a row.** No `Mod-Enter`. `Backspace` at the start of the first cell selects the table.
11. **An empty paragraph is kept before and after tables at the document's edges,** so selections and arrow keys can always leave a table; it writes nothing in Markdown.
12. **Inline code that GFM can't hold in a cell is written as text,** losing the code mark. Inline HTML is written with `&#124;` and spaces, keeping its meaning but not its exact source.
13. **Selections are widened over whole tables,** rather than blocked or clamped, and the paragraphs around a deleted table may join.
14. **Cells past the header's width are dropped when loading Markdown,** so a saved table renders as before. Pasted HTML keeps every cell.
15. **In a cell, structural keys are handled or swallowed** by one handler, the table plugin's `handleKeyDown`, which also gets ProseMirror's synthetic keys on mobile. A DOM change that no key event made is ignored when it would change more than one cell or cross a table's edge.
16. **`prosemirror-tables`, `-model`, `-state`, `-transform` and `-view` are peers** at ranges that give one shared copy, `-model` from the version that validates attributes when a node is created.
17. **A popover above the table, on by default,** clear of the link and image popovers in its cells or stacked with them where they would overlap (`design/popover-stacking.md`), with no default key for `openTableEditor`.
18. **Tables from other applications are normalised towards what they look like** ([#1328](https://github.com/marekdedic/prosemirror-remark/issues/1328)): cells stay in their columns, the first row is always the header, a column's alignment comes from its body if the header has none, a single cell is its content, and tab-separated text is a table when it can hardly be anything else.
