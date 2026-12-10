# Design: GFM tables

Status: proposed

## Problem

GFM tables aren't supported ([#275](https://github.com/marekdedic/prosemirror-remark/issues/275)). Table syntax is kept as plain paragraph text, so it survives a round trip but can't be edited as a table, and GFM spec example 200 is a known failure.

GFM tables are much narrower than HTML tables:

- Exactly one header row, always the first row.
- Cells hold inline content on a single line. There's no way to write a hard break in a cell.
- No `colspan`, `rowspan` or column widths.
- Alignment per column (`left`, `center`, `right` or none), written in the delimiter row. In mdast, it's `table.align`, one entry per column.
- Body rows may have fewer or more cells than the header: GFM pads short rows with empty cells and ignores extra cells.

## Goals

- Tables load from and serialize to Markdown losslessly, except for cells past the header's width, which GFM doesn't render (decision 14). Tables are written aligned, so they read well as Markdown source.
- **No document the schema allows is one that Markdown can't represent.**
- **No edit changes a table's structure in a way the user didn't ask for,** whether it comes from this package, upstream, ProseMirror's base commands or the browser.
- Users can create tables, move between cells, add and remove rows and columns and set column alignment from the keyboard and from a popover, without the app building any UI. Apps can do the same from their own UI.
- Rendering follows `design/custom-ui.md`.

## Non-goals

- Merged cells, column widths and resizing.
- Block content in cells.
- Normalising pasted HTML beyond what [Parsing HTML](#parsing-html) does (splitting `rowspan`, block content, tables without a header row), and turning pasted tab-separated text into a table ([#1328](https://github.com/marekdedic/prosemirror-remark/issues/1328)).
- Moving rows and columns, and sorting.
- Changing or removing the header row. Rows can't be added above it, and it can't be deleted except with the whole table.

## Principles

The schema can't hold everything GFM needs: ProseMirror fits invalid content in rather than failing (`tr.insert`, `tr.delete`, `tr.replace` and `replaceSelectionWith` fill in or wrap what's missing, so deleting the header row gives the table a new empty one, and inserting a body row before it splits a new table off), and nothing in a schema keeps a table rectangular. So validity is kept by a few general mechanisms, each in one place, rather than by fixing paths one at a time:

1. **The schema holds what it can** ([Schema](#schema)): one header row first, inline content without hard breaks, no spans, alignment only on header cells.
2. **Tables and cell content are only built by two functions** ([Building tables](#building-tables)), on every path that creates them.
3. **A node is never inserted by fitting it through an isolating node** ([Inserting nodes](#inserting-nodes)).
4. **One normalisation keeps what the schema can't** ([Normalisation](#normalisation)): rectangular tables, a textblock around every table, and selections that don't cross a table's edge or join cells.
5. **In a cell, every structural key and input goes through one handler** ([Keys and input in a cell](#keys-and-input-in-a-cell)), and is either handled or swallowed, never left to base commands or the browser.
6. **Upstream commands are wrapped, never exposed** ([Commands](#commands)): ours check their own preconditions on one resolved cell rectangle.
7. **One copy of every shared package** ([Dependencies](#dependencies)).

## Design

### Dependencies

- **`prosemirror-tables`** provides `TableMap`, `CellSelection`, the row and column operations and the `tableEditing` plugin.
- **Peers, all on the `external` list in `vite.config.ts`,** at `prosemirror-tables`' own dependency ranges or above: `prosemirror-tables` `^1.8.5`, `prosemirror-model` `^1.25.4` (up from `^1.19.3`), `prosemirror-state` `^1.4.4` (up from `^1.4.3`), `prosemirror-transform` `^1.10.5` (new) and `prosemirror-view` `^1.41.4` (new; the alignment decorations need it at runtime). A second copy of any of them breaks `instanceof` checks between this package, `prosemirror-tables` and the app, and two copies of `prosemirror-tables` register `CellSelection`'s JSON ID twice and throw. `prosemirror-keymap` isn't a peer: `prosemirror-tables` only uses its stateless `keydownHandler`. The ranges are checked on every `prosemirror-tables` upgrade. The raised minimums apply to every user of the package, so the release notes say so.
- **`micromark-extension-gfm-table`** and **`mdast-util-gfm-table`**, wired through `buildUnifiedExtension()` and bundled, like the other GFM extensions.
- **`get-east-asian-width`**, bundled, for `displayWidth`. `string-width` can't be used: it builds an `Intl.Segmenter` when the module loads and uses `v`-flag regular expressions, both missing in the `browserslist` target.

**`displayWidth`** (`src/utils/displayWidth.ts`) is passed to `mdast-util-gfm-table` as `stringLength`, so that columns line up in the Markdown source. Over a string's code points, it adds:

- 0 for control characters, combining marks (`\p{M}`), zero-width joiners, variation selectors (U+FE00–U+FE0F), emoji modifiers (U+1F3FB–U+1F3FF), a code point right after a zero-width joiner, and the second of a pair of regional indicators;
- 2 for `Emoji_Presentation` code points, `Extended_Pictographic` code points followed by U+FE0F, and East Asian wide and fullwidth characters;
- 1 otherwise, so text-presentation symbols such as © and ▶ and ambiguous characters count 1.

A miscount only misaligns padding, never changes what the Markdown means. Regular expressions use only General Category property escapes: the target goes down to Chrome 66, which lacks binary emoji properties, and the build turns regex literals into `RegExp` calls that run at load, so an unsupported one would stop the package from loading. `es-check` can't see this (see `AGENTS.md`), so a bundle check rejects other property escapes, `v`-flag regexes and `Intl.Segmenter` in `dist/`. Emoji are looked up in code-point range tables (`src/utils/emojiRanges.ts`), generated by a script in `scripts/` from Node's `\p{Extended_Pictographic}` and `\p{Emoji_Presentation}` and committed with their Unicode version. A test compares them with the running Node only when `process.versions.unicode` matches, since CI runs Node versions with different Unicode versions.

### Schema

```
table              content: table_header_row table_row*    group: block   isolating   tableRole: table
table_header_row   content: table_header+                                               tableRole: row
table_row          content: table_cell+                                                 tableRole: row
table_header       content: table_inline*                  isolating   attrs: colspan, rowspan, align   tableRole: header_cell
table_cell         content: table_inline*                  isolating   attrs: colspan, rowspan          tableRole: cell
```

- **The header row is its own type,** so a table without one, or with two, isn't valid content. `thead`/`tbody` wrapper nodes aren't possible, since `TableMap` takes the table's children as its rows.
- **`table_row` comes after `table_header_row`:** `tableNodeTypes()` keeps the last type per role and creates new rows from it.
- **The table and its cells are `isolating`,** so ProseMirror's base commands don't join, lift or split across cells or the table's edge.
- **`colspan` and `rowspan`** are kept because `TableMap` reads them, default to `1` and `validate` only `1` (attribute `validate` needs `prosemirror-model` 1.22), so `mergeCells` and anything else that sets a span throws. There's no `colwidth`.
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

`TableExtension` depends on the other four, in this order, and carries the unified wiring and the plugins. `GFMExtension` includes it, configured under the `table` key. `prosemirror-unified` puts node extensions' plugins before mark extensions', so the table's plugins run before `LinkExtension`'s.

### Building tables

- **`toCellContent(schema, content)`** turns any fragment into content that fits `table_inline*`: blocks are flattened to their inline content, textblocks joined with a space, hard breaks become spaces, and an inline node outside `table_inline` becomes a text node with its `textContent`, keeping marks the cell allows, or is dropped when that's empty (an inline atom). Every path that puts content into a cell uses it: loading Markdown, parsing HTML, paste and drop. Cells are never created with `createAndFill`, which gives nothing when content doesn't fit and would shift the rest of the row.
- **`buildTable(schema, rows, width)`** takes rows of cell contents, makes the first row the header (keeping alignment where its cells have it), pads every row at its end to `width` with empty cells, cuts rows past it, and passes every cell through `toCellContent`. The caller chooses the width: the header's for Markdown, as GFM renders it, and the widest row's for HTML (counting spans, see [Parsing HTML](#parsing-html)) and pasted grids, as a browser renders them. Every path that creates a table uses it: loading Markdown, parsing HTML, pasting a grid outside a table, `insertTable` and the input rule.

### Inserting nodes

A command that inserts a node checks where it will go before it applies: an inline node where `canReplaceWith` allows it at the selection; a block node at the selection if that's a block position, or else where the parent of the selection's textblock can hold it, splitting the textblock at the selection, and only if that textblock isn't isolating. A cell is an isolating textblock, so no block node is ever inserted into one by splitting it. This covers `insertTable`, and this package's existing commands:

- **`BreakExtension`** inserts a hard break only where it can go, so not in a cell.
- **`HorizontalRuleExtension`'s `Mod-_`** works as before outside tables, including splitting a paragraph at the caret, and doesn't apply in a cell.

### Loading Markdown

`unistToProseMirrorTest()` can't see a node's parent, and children are converted first, so a row or cell can't tell whether it's in the header. As for HTML blocks (`src/utils/blockHTML.ts`), a unified transformer runs after parsing and, for every `table`, marks its first row and that row's cells as the header (`WeakSet`s) and records each header cell's alignment from `table.align` (`WeakMap`). The row and cell extensions pick their node type from the marks, and `TableExtension` builds the table with `buildTable` at the header's width. Cells past it are dropped, as GFM does when rendering, and their text is lost on save, which `docs/guide/markdown-output.md` lists.

### Writing Markdown

`TableExtension` writes `align` from the header cells and cuts body rows to the header's width, so a non-rectangular table (only possible from outside Markdown, such as JSON) is written as loading would read it. Stringify options go to `gfmTableToMarkdown()`: `tablePipeAlign: true`, `tableCellPadding: true` and `stringLength: displayWidth`.

**Every cell is written so that it reads back as the same cell.** `mdast-util-gfm-table` escapes `|` in text and inline code and writes line endings in text as `&#xA;`. The cell extensions do the rest:

- **Leading and trailing whitespace,** which the parser trims, is written as `&#x20;`.
- **Inline code:** line endings are written as spaces, as inline code renders them. An odd run of backslashes right before a `|` (`C:\|x`) can't be written in a code span in a table, since `\\|` reads as an escaped backslash and a cell boundary, so such a span is written as escaped text, losing the code mark (decision 12). An even run round-trips as code.
- **Inline HTML** is written raw, so `|` becomes `&#124;` and each line ending, with the whitespace around it, a space. Both mean the same to a browser, except a `|` in an HTML comment and a line ending in an attribute value.
- **A link that would be written as an autolink** (by the same predicate as `mdast-util-to-markdown`'s `formatLinkAsAutolink`, `mailto:` included) and has a `|` in its URL is written in resource form, since the escaped `|` would become `%7C` in an autolink. Other links and images round-trip with `\|`. References are already written as inline links, so labels never reach a cell.

A round-trip test with a table of awkward cell contents pins all of this.

### Tables in tight lists

In a tight list item, no blank line is written between blocks, and tables interact with their neighbours in ways `needsBlankLine` (`src/utils/listSpread.ts`) doesn't yet cover:

- A table is only ended by a blank line or another block structure, so a **paragraph, a table or HTML of unknown kind** right after it becomes its rows. HTML of kinds 1–7 starts a block and ends the table.
- A **table right after a container** (blockquote or list) that ends, at any depth, in a paragraph is read as that paragraph's lazy continuation, and after one that ends in a table, as a paragraph.
- A table can interrupt a paragraph, so a **table right after a paragraph** needs nothing.

So, before every existing branch: when the left block is a table, `needsBlankLine` returns whether the right block is a paragraph, a table or an `html_block` whose `htmlKind` is `undefined`. When the right block is a table and the left block is a container ending in a paragraph or a table, it returns `true`. Otherwise it falls through, so that the existing `html_block` branch still applies. A test round-trips every pair of a table and another kind of block, in both orders, in a tight list item.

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

The `table` element's parse rule builds the whole table with `getContent` and `buildTable`, from the DOM ProseMirror has already parsed into a detached document under its own Trusted Types policy, so this package never parses an HTML string itself. The rule doesn't match a table without any cell (`getAttrs` returns `false`), whose content is then parsed as ordinary content. Otherwise, `getContent`:

- takes the table's own rows (of its `thead`, `tbody` and `tfoot`, and its `tr` children, not a nested table's), in order, the first row of the `thead` or the first row as the header;
- types each cell by its row, taking a header cell's `align` from its `align` attribute or `text-align` style if the value is one of the three;
- splits `colspan` into `n − 1` empty cells after the cell, where `n` is its `colSpan` DOM property (which browsers keep between 1 and 1000). The table's width is the widest row's sum of spans, capped at 100 columns, and no row is split past it, which bounds what a pasted table can grow to. `rowspan` isn't split, so rows below come out short ([#1328](https://github.com/marekdedic/prosemirror-remark/issues/1328));
- builds the table at that width, so a ragged table keeps all its cells (up to the cap).

### Normalisation

One plugin, listed before `tableEditing`, keeps three properties that the schema can't, all computed by one function, `normalize(state)`, which returns a transaction that fixes them in this order, or nothing:

1. **Every table is rectangular,** at the header's width (long body rows cut, short rows padded at their end), as loading does. Tables only become non-rectangular from outside, such as JSON, since `buildTable` and every command keep them rectangular. `fixTables` would pad to the widest row, and when only the header is short, at the row's start, shifting every header and alignment; with this first, it finds nothing to fix. Serializing cuts tables the same way, so the Markdown doesn't depend on whether this has run.
2. **There's a textblock outside tables before and after every table:** when the document's first non-empty textblock is in a table, there's exactly one empty paragraph at the document's start before it: one is added if there's none, and surplus empty paragraphs there are removed. Likewise at the document's end. A selection can then always be widened past a table, and the arrow keys can always leave one. Serializing leaves out every empty paragraph at the document's start and end, so the Markdown is the same with or without them.
3. **No selection crosses a table's edge or joins cells** ([Selections](#selections)).

It runs:

- in `appendTransaction`, for every transaction that changes the document or the selection;
- from the plugin's view, for a state no transaction led to (`EditorState.create` with a document from JSON or a saved selection, `EditorState.fromJSON`, `view.updateState`): when the view is created and when `update()` sees a state its `appendTransaction` didn't produce. The fix is deferred to a microtask, since a dispatch from the view's constructor would run before an app's `dispatchTransaction` can refer to its `view` variable, and one from `update()` would nest `updateState` calls. The microtask runs `normalize` on whatever the view's state is by then, unless the view has been destroyed, and dispatches its fix if there is one. It doesn't give up when the state has changed in the meantime, since a transaction that changed neither the document nor the selection (such as a meta-only one an app dispatches right after creating the view) doesn't reach `appendTransaction`'s normalisation. It's dispatched with `addToHistory: false` and the exported meta key `tableNormalizeKey`, so it's no undo step and apps tracking unsaved changes can ignore it.

`normalize` is idempotent, so neither path fires again on its own output. Its fixes also converge when several clients make them concurrently in collaborative editing: two edge paragraphs added at once are reduced to one, and a row padded by two clients comes out too long and is cut back to the header's width.

### Selections

Commands, the popover and the keys need to know where the selection is in a table, and each resolves it with one of two helpers:

- **`cellRect(state)`:** the cell of a caret, text selection or inline node selection in a cell; the rectangle of a `CellSelection`; or the first cell of a table selected as a node. Nothing in a non-rectangular table, so `TableMap`'s gaps are never acted on.
- **`inCell(state)`:** the same, except a table selected as a node, which is left to other keymaps as any selected node is.

`normalize` changes every `TextSelection` in one step that doesn't change its own output:

1. **An end in a table the other end isn't in is moved out of it,** away from the other end, to the nearest text position that isn't in any table the other end isn't in, which always exists ([Normalisation](#normalisation)). The anchor moves first, against the head, then the head, against the anchor's new position. "In a table" includes tables nested in list items and blockquotes: the end moves past the table, not past its container.
2. **Both ends in different cells of one table** becomes a `CellSelection` from the anchor's cell to the head's.

So a selection dragged, `Shift`-clicked or extended into a table takes in the whole table, as in word processors, and deleting, typing over, copying or cutting it acts on whole tables. Running before `tableEditing` also keeps its own normalisation, which collapses a selection ending at a cell's start, from seeing one it would collapse.

- **The rule depends only on the new selection.** During a mouse drag, ProseMirror delays writing the selection to the DOM, so the next `mousemove` can read the head inside the table again, and a rule that looked at the previous selection would flicker.
- **A mouse drag that starts in a cell and leaves the table:** upstream's `handleMouseDown` makes a `CellSelection` and ignores DOM selection changes until `mouseup`, so outside the table it would stay one cell. During such a drag, the plugin listens for `mousemove` and, while the pointer is outside that table, sets a `TextSelection` from the drag's start to `posAtCoords`, which step 1 widens. Back in the table, upstream's `CellSelection` takes over. The listener ends on `mouseup` and `dragstart`.
- **Shrinking with the keyboard** is done by the `Shift`-arrow keys ([Keys](#keys-and-input-in-a-cell)), so a selection never shrinks into a cell.
- **The paragraphs around a widened table can join.** A widened end before a table sits at the end of the paragraph before it, so deleting the selection joins that paragraph with the rest of the one after the table, as for any selection across paragraphs. That's accepted and documented in `docs/guide/gfm.md`.

### Keys and input in a cell

Keys in a cell go through **one handler, `handleCellKey(view, key)`,** which acts only when the view is editable (DOM handlers run in a read-only editor too), no composition is in progress (`event.isComposing`, `keyCode` 229 or `view.composing`, so that an `Enter` confirming an IME conversion isn't taken as a table key) and `inCell(state)`. It's reached from three points, because no single one sees every key in every browser:

1. **`handleDOMEvents.keydown`,** which runs before input rules and every keymap (`pmu.plugins()` puts extensions' keymaps before extension plugins), for every key below except `Enter` with modifiers. It handles a key only where ProseMirror's own keydown would dispatch it: not `Enter` on iOS, which ProseMirror lets through and handles from the DOM change or a 200 ms fallback, and not `Enter` on Chrome Android, which ProseMirror ignores because it comes mid-composition there. Both reach point 2 as synthetic keys.
2. **The plugin's `handleKeyDown`,** which runs after every extension's keymap and before `baseKeymap`, for every key below. It catches `Enter` with modifiers after apps' own keymaps listed before `pmu.plugins()` (so `Mod-Enter` can still submit a form), and the synthetic `Enter` and `Backspace` events ProseMirror creates on Android and iOS from DOM changes. On the synthetic path, extension keymaps run first, so a test pins that none of this package's keymaps acts on `Enter`, `Backspace` or `Delete` in a cell.
3. **`handleDOMEvents.beforeinput`,** as the last line for input that no key point saw: it cancels `insertParagraph`, `insertLineBreak` and `delete*` input whose target range leaves or splits the cell, without acting. It leaves alone input that ProseMirror turns into a synthetic key, which then reaches point 2: `insertParagraph` on iOS and Android, and `deleteContentBackward` on Chrome Android. Cancelling those would stop the table's own `Enter` and `Backspace` there, and acting on them would run them twice, since ProseMirror's synthetic key (on iOS, its fallback) follows anyway. Input that stays in the cell, such as deleting a character mid-cell, is left alone. Firefox before 87 has no `beforeinput`, so the key points are still needed.

A key handled at one point is cancelled there, so it doesn't reach a later one.

| Where | Key | Does | Stage |
|---|---|---|---|
| a cell | `Enter` | puts the caret at the end of the cell below. In the last row, adds a body row first. With a `CellSelection`, applies to the head cell | 1 |
| a cell | `Enter` with any modifiers | nothing | 1 |
| a cell's start, empty selection | `Backspace` with any modifiers, macOS `Ctrl-h` | nothing; in the first cell, plain `Backspace` selects the table (stage 2), and a second one deletes it | 1 |
| a cell's end, empty selection | `Delete` with any modifiers, macOS `Ctrl-d`, `Alt-d` | nothing | 1 |
| an inline node selected in a cell | `Backspace`, `Delete` | deletes the node | 1 |
| a cell | `Tab` | selects the next cell's content (`goToNextCell`). In the last cell, adds a body row and moves to its first cell | 2 |
| a cell | `Shift-Tab` | selects the previous cell's content. Not handled in the first cell, so focus leaves the editor | 2 |
| a cell's edge | arrow keys | move to the neighbouring cell, or to the nearest text position before or after the table | 2 |
| a cell's edge | `Shift`-arrow keys | start a `CellSelection` from the cell to its neighbour, or extend one | 2 |
| just past a table | `Shift`-arrow towards it | moves the head to before the table and any adjacent ones (handled outside `inCell`) | 1 |

Swallowing matters at a cell's edge because isolating cells make every base command return `false` there, and the browser's own deletion or line break would then merge or split cells in the DOM. A non-empty selection is deleted as usual, since `deleteSelection` keeps cells and normalisation keeps text selections inside one cell.

- **Arrow keys** are our own, since upstream's `atEndOfCell` looks for the cell from the textblock's parent and never finds a cell that's a textblock itself (worth fixing upstream). The edge is found with `view.endOfTextblock()`. They reuse upstream's `nextCell` and `CellSelection`. `prosemirror-gapcursor` is recommended alongside.
- **`Backspace` in a paragraph right after a table** keeps ProseMirror's behaviour with an isolating table: an empty paragraph is deleted, otherwise the table is selected.
- **List items' `Tab` and `Shift-Tab`** would sink or lift a whole item around a table when the table doesn't handle them (`Shift-Tab` in the first cell, a table selected as a node), so they don't apply when the selection is in a table or is a node selection of one, checked by `tableRole`, so that list extensions don't depend on table extensions.
- **Block input rules** need a paragraph, or a wrapping a row can't hold, so they don't apply in a cell. Tests pin it.

### Paste and drop

The table's plugin, listed before `tableEditing`, handles paste and drop in two steps.

**Classify the slice,** as upstream's `pastedCells` does: while the slice is open on both sides, a single top-level table is unwrapped, then a single row, then a single cell. If rows or cells remain, it's a **grid**, padded to a rectangle; a closed table is a grid too, however it was copied. Text copied from inside one cell unwraps to inline content, so it's not a grid, while a cell copied from a one-cell `CellSelection` is closed and stays a 1×1 grid.

**Plain text** is parsed by `prosemirror-unified`'s `clipboardTextParser` as anywhere else, with its rules (plain-text pastes and text inside inline code stay literal). When the target is in a table, the clipboard has no `text/html` and the parsed slice is neither a grid nor fits `table_inline*`, the clipboard's `text/plain` is used literally instead, line endings as spaces, since flattening it would drop its syntax (`# Title`, `---`). So a Markdown table pasted as text is still a grid, and `**bold**` is still bold.

**Act by target** (the selection for a paste, the drop position from `posAtCoords` and `dropPoint` for a drop):

| Slice | Target | Result |
|---|---|---|
| grid | `cellRect` | each target cell's **content** is replaced with that of the pasted cell landing on it (`toCellContent`); cells keep their types and alignment. Over a larger `CellSelection`, the grid repeats to fill it. A grid sticking out past the table grows it (header cells without alignment, body rows). The pasted area is selected |
| fits `table_inline*` | `inCell`, not a `CellSelection` | left to ProseMirror and later handlers (`false`), so a URL pasted over text still becomes a link |
| anything else | `inCell` | flattened with `toCellContent` into every selected cell |
| grid | outside any table | built with `buildTable` at the widest row's width and inserted as a closed table where a block can go |
| anything else | outside any table | left to ProseMirror |

**Drops** follow the same table. On a move, the handler deletes the source (`view.dragging.node` if set, the selection otherwise) and inserts at the mapped drop position, in one transaction. A drop whose target is inside the dragged content does nothing, and dragging cells within a table copies their content.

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

Every command except `insertTable` works on `cellRect(state)` and doesn't apply without one. Each checks its own preconditions on the rectangle, the same with and without `dispatch`, and only then runs the upstream operation, on a state whose selection is a caret in the rectangle's cell when the table is selected as a node (upstream's helpers would find no cell or the last one):

- **`insertTable`:** `columns` (default 2) is an integer of at least 1, `rows` (default 1) an integer of at least 0. Builds the table with `buildTable` and inserts it as in [Inserting nodes](#inserting-nodes), replacing an empty paragraph the caret is in, with the caret in the first header cell. Doesn't apply in a table or code block.
- **`addTableRowBefore`, `deleteTableRow`:** don't apply when the rectangle includes the header row. Deleting every body row leaves a header-only table, which is valid GFM.
- **`addTableColumnBefore`/`After`:** add a header cell without alignment and body cells, built by the command itself, since upstream inserts a body cell into the header row of a header-only table.
- **`deleteTableColumn`:** doesn't apply when the rectangle covers every column.
- **`setTableColumnAlign`:** sets the alignment of every column in the rectangle. When nothing would change, it applies but dispatches nothing.
- **`openTableEditor`:** focuses the popover's first enabled control. Doesn't apply when the popover is off or the editor isn't editable.

The names carry `Table` to avoid clashing with `prosemirror-tables`' exports. Upstream commands aren't re-exported, and the extension reference warns that `addRowBefore`, `deleteRow` and `addColumnBefore`/`After` restructure the header row without failing. `toggleHeader*` and `mergeCells` throw on our schema. `tableEditing` is included as `tableEditing({ allowTableNodeSelection: true })`.

### Input rule

`Enter` at the end of a paragraph whose whole text is one line of the form `| a | b |` replaces it with a table built by `buildTable`: header cells from the text between the pipes, trimmed, with their marks, and one empty body row, with the caret in the first body cell.

- The line must start and end with two different pipes that aren't code, and is split only at pipes that aren't code. `||` gives one empty header cell. A paragraph with a hard break doesn't match.
- It's an `EnterInputRule` without `inCodeMark: false`, which would skip any line with inline code. It builds its own transaction with the checks of `replaceParagraphOnEnter` (start of a paragraph, `Enter` at its end, the parent can hold a table), so it never applies in a cell.

### Popover

A popover above the table with the selection, built on `EditorPopover` like the link and image popovers, and a control in the sense of `design/custom-ui.md`.

```html
<div class="prosemirror-remark-table-editor" role="group" aria-label="Table">
  <button type="button" class="prosemirror-remark-table-editor-row-above">Row above</button>
  <button type="button" class="prosemirror-remark-table-editor-row-below">Row below</button>
  <button type="button" class="prosemirror-remark-table-editor-row-delete">Delete row</button>
  <button type="button" class="prosemirror-remark-table-editor-column-left">Column left</button>
  <button type="button" class="prosemirror-remark-table-editor-column-right">Column right</button>
  <button type="button" class="prosemirror-remark-table-editor-column-delete">Delete column</button>
  <span class="prosemirror-remark-table-editor-align" role="group" aria-label="Alignment">
    <button type="button" aria-pressed="true">None</button>
    <button type="button" aria-pressed="false">Left</button>
    <button type="button" aria-pressed="false">Center</button>
    <button type="button" aria-pressed="false">Right</button>
  </span>
  <button type="button" class="prosemirror-remark-table-editor-delete">Delete table</button>
</div>
```

- **Shown** while the editor has the focus, is editable and `cellRect` resolves, without taking the focus; **hidden** under the same rules as the link popover. **Placed** above the table, at its start edge, with `positionPopover`, not above a cell: the link and image popovers go above a link or an image in a cell, and both can show at the same time, so the table popover stays clear of the table's content. A link or image in the table's first row is the exception: its popover goes just above it, where the table popover is, so the two can overlap. That's accepted, and how the popovers should share space is part of [#1299](https://github.com/marekdedic/prosemirror-remark/issues/1299). In a long table scrolled past its top, the popover scrolls out of view with it; the commands still work from the keyboard and the app's UI.
- **Buttons** run the commands and are `disabled` where they don't apply. Each click is one transaction and doesn't take the focus from the editor. From the keyboard, the focus stays on the button; if it has become disabled, the focus moves to the next enabled control, or the previous one, since the browser would otherwise move it to the page's body and hide the popover. After "Delete table", the focus returns to the editor.
- **Columns are left and right on screen,** following the table's computed direction. Alignment is physical in GFM, so its buttons are left and right in any direction. They're toggle buttons with `aria-pressed`; over columns with different alignments, none is pressed.
- **Keys:** `Tab` and `Shift-Tab` move between controls, `Escape` returns the focus to the editor with its selection. No key is bound to `openTableEditor`, as for `openImageEditor`.
- **Texts** from `texts`: `tableEditor`, `tableRowAbove`, `tableRowBelow`, `tableRowDelete`, `tableColumnLeft`, `tableColumnRight`, `tableColumnDelete`, `tableAlign`, `tableAlignNone`, `tableAlignLeft`, `tableAlignCenter`, `tableAlignRight` and `tableDelete`.
- **Turning it off:** `new GFMExtension({ table: { editor: false } })` drops the popover plugin and keeps everything else, as for links and images.

### Default stylesheet

`style.css` gets borders and padding on cells (`border-collapse: collapse`) in the translucent grey of the code block's tab, so it works on light and dark pages; a slightly darker background on `th`; the selected-cell overlay for `prosemirror-tables`' `selectedCell` class (`.prosemirror-remark-table .selectedCell::after`, with `position: relative` on cells); and the popover, styled like the link popover. `prosemirror-tables/style/tables.css` isn't used: it's mostly for column resizing, gives every column the same width and has no borders.

## Implementation stages

Each stage is a PR and leaves the package consistent. `GFMExtension` includes tables from the first stage.

1. **Tables as content, safe to edit:** dependencies and `displayWidth`, the schema and extensions, `buildTable` and `toCellContent`, inserting nodes (with the `BreakExtension` and `HorizontalRuleExtension` changes), loading and writing Markdown, tight lists, the DOM contract and HTML parsing, normalisation and selections (with the mouse drag), the key handler with the stage-1 keys of the table and `beforeinput`, the list item and `Shift`-arrow-past-a-table keys, the alignment decorations, `tableEditing`, paste and drop, the stylesheet, and the docs (`docs/guide/gfm.md`, `docs/guide/markdown-output.md`, `docs/reference/extensions.md`, and the "Applying the design" section of `design/custom-ui.md`). Spec example 200 leaves the known failures. Everything that keeps structure safe is in this stage, because users press those keys and make those selections anyway.
2. **Keyboard navigation:** the stage-2 keys.
3. **Commands and the input rule.**
4. **The popover,** with the texts and `editor: false`.

## Testing

- **Building:** `toCellContent` with blocks, hard breaks, an app's own inline node and an inline atom; `buildTable` padding and cutting at a given width.
- **Inserting nodes:** `insertTable`, `Mod-_` and the hard break in an empty paragraph, mid-paragraph, at a paragraph's end and in a cell.
- **Markdown:** alignment in every combination, a header-only table, short and long rows, and the round-trip table of awkward cell contents: `|` in text and inline code, inline code with one, two and three backslashes before `|` and with a line ending, leading and trailing spaces, a cell of spaces, `-` and `:-:` as text, line endings in text, inline HTML with `|` and line endings, `<br>`, links and images with `|`, an autolink-style and a `mailto:` link with `|`, CJK and emoji for padding.
- **`displayWidth`:** ASCII, CJK, fullwidth forms, combining marks, emoji with variation selectors, modifiers and ZWJ, flags, control characters, © and ▶ (1), ❤ followed by U+FE0F (2); the emoji tables against Node when the Unicode versions match; the bundle check.
- **Tight lists:** every pair of a table and another kind of block, in both orders, including HTML of each kind and of unknown kind after a table, round-trips, and the list becomes loose only where needed.
- **Schema:** `tableNodeTypes(schema).row` is `table_row`; every inline node of the bundles except `hard_break` is in `table_inline`; `mergeCells` and `toggleHeaderRow` throw; the documents raw upstream `addRowBefore`, `deleteRow` and header-only `addColumnBefore`/`After` produce, so a change upstream shows up.
- **HTML:** our `toDOM` output round-trips; no `thead`, `td` in the header and `th` in the body; `colspan` of `0`, `abc`, `2` and `1000`; spans in every row (`a | b(2)` over `c(2) | d` gives three columns); a table wider than 100 columns; a table with no cells; a ragged table; `rowspan`; a nested table; pasting with Trusted Types enforced (in Chromium).
- **Normalisation:** a meta-only transaction dispatched right after the view is created doesn't stop the deferred fix; a JSON table with long and short rows, a document starting or ending with a table or with a list ending in one, or with several empty paragraphs before such a table (as two collaborating clients would leave it), and a selection across a table's edge, each set with `EditorState.create` and with `updateState`, are fixed after the view is created, with a `dispatchTransaction` that refers to the app's `view` variable, no undo step and `tableNormalizeKey` set; the Markdown is the same before and after; `cellRect` resolves nothing in a non-rectangular table; and `normalize` run on its own output changes nothing, for every case in this list and under Selections.
- **Selections:** from before and after a table into it, by drag, `Shift`-click and `Shift`-arrows, then deleting, typing over and cutting; a mouse drag from a cell out of the table and back (in Chromium); a drag-like sequence alternating between a cell and past the table; between two tables; adjacent tables; tables at the document's edges and in list items; across cells of one table; `Shift`-arrows shrinking; the paragraphs joining.
- **Keys and input:** every row of the keys table, through each of the three points, including synthetic `Enter` and `Backspace` through `handleKeyDown`, the iOS sequence (`keydown`, `beforeinput`, the fallback) and the Chrome Android one (`keydown` with `keyCode` 13 and 229, `beforeinput`, the DOM change), each acting exactly once; nothing acts in a read-only editor, during composition or with the table selected as a node; an extension keymap listed before the table never sees the keys of point 1; an app keymap before `pmu.plugins()` gets `Mod-Enter` in a cell; `Backspace` after a table; list `Tab` and `Shift-Tab` in a table; block input rules in a cell. Vertical arrow keys in Chromium, since jsdom can't compute `endOfTextblock`.
- **Paste and drop:** every row of the paste table, including a word copied from a cell pasted mid-text in another cell, a one-cell `CellSelection` copied, a URL over text in a cell, an image node-selected in a cell, plain text `**bold**`, `# Title`, `---` and a Markdown table into a cell, `Ctrl-Shift-V` and a paste inside inline code in a cell, a whole table as HTML with and without slice context and as a node, rows outside a table, a grid growing the table or repeated over a larger `CellSelection`; drops as move and copy, of an unselected draggable node, onto the dragged content itself, and of cells within a table.
- **Input rule:** matches; no leading or trailing pipe; `|` alone; `||`; pipes in inline code; a leading or trailing pipe in inline code; a hard break; `Enter` mid-line; in a cell.
- **Commands:** each in the header row, in body rows, with a `CellSelection`, with a node-selected table, in a header-only table and outside a table, with and without `dispatch`; `insertTable` with `0`, negative and fractional sizes.
- **Popover:** placed above the table, not overlapping the link popover for a link in a body row (in Chromium); showing and hiding, disabled buttons and the focus moving off them, `aria-pressed`, each button, a right-to-left table, a node-selected table, `Escape`, "Delete table", `editor: false`.
- **Bundles:** `GFMExtension` parses and serializes tables, and spec example 200 passes.

## Decisions

1. **`prosemirror-tables` with our own node specs,** restricted to what GFM can hold, rather than writing cell selection and table commands from scratch.
2. **The schema enforces the header row** with a separate row type. Upstream commands that would restructure it are wrapped, not trusted.
3. **Alignment is stored only on header cells,** with decorations on body cells.
4. **Cells are `table_inline*` textblocks,** without hard breaks.
5. **Validity is kept by a few mechanisms, each in one place:** `buildTable` and `toCellContent`, inserting nodes, `normalize`, `handleCellKey`, and `cellRect`.
6. **A transformer marks the header** when loading Markdown, as for HTML blocks.
7. **Tables are written aligned,** with our own `displayWidth`, since `string-width` and emoji property escapes don't run in the whole browser target.
8. **The header row is fixed.**
9. **Paste replaces cell content, not cells.**
10. **`Enter` moves to the cell below, and `Tab` in the last cell adds a row.** No `Mod-Enter`. `Backspace` at the start of the first cell selects the table.
11. **An empty paragraph is kept before and after tables at the document's edges,** so selections and arrow keys can always leave a table; it writes nothing in Markdown.
12. **Inline code that GFM can't hold in a cell is written as text,** losing the code mark. Inline HTML is written with `&#124;` and spaces, keeping its meaning but not its exact source.
13. **Selections are widened over whole tables,** rather than blocked or clamped, and the paragraphs around a deleted table may join.
14. **Cells past the header's width are dropped when loading Markdown,** so a saved table renders as before. Pasted HTML keeps every cell.
15. **In a cell, structural keys and input are handled or swallowed,** at three points so that every browser and apps' own shortcuts are covered.
16. **`prosemirror-tables`, `-model`, `-state`, `-transform` and `-view` are peers** at ranges that give one shared copy.
17. **A popover above the table, on by default,** clear of the link and image popovers in its cells except in the first row ([#1299](https://github.com/marekdedic/prosemirror-remark/issues/1299)), with no default key for `openTableEditor`.
18. **HTML normalisation beyond `colspan` and tab-separated paste are a follow-up** ([#1328](https://github.com/marekdedic/prosemirror-remark/issues/1328)).
