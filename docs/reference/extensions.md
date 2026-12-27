# Extensions

Every Markdown construct is supported by its own extension. This page lists them all, with the ProseMirror node or mark each one provides, the HTML it renders in the editor, its input rules and keyboard shortcuts, and its commands. For the classes to use in your CSS, see [Styling the editor](/guide/styling).

The node and mark names are the ones in the schema returned by `pmu.schema()`, so you can use them with ProseMirror's commands, for example `toggleMark(schema.marks.strong)` or `setBlockType(schema.nodes.heading, { level: 2 })` from `prosemirror-commands` for a toolbar button. The commands listed here are exported from `prosemirror-remark`. They're ordinary ProseMirror commands, so calling one without `dispatch` tells you if it applies, for example to disable its button. The ones that open a popover also need the view, as in `openLinkEditor()(view.state, view.dispatch, view)`.

Node views only work if you pass `pmu.nodeViews()` to your `EditorView`, and everything else interactive needs `pmu.plugins()`, both as shown in [Getting started](/guide/getting-started).

In keyboard shortcuts, `Mod` is `Cmd` on macOS and `Ctrl` elsewhere.

Input rules that start a block (headings, lists, block quotes, …) work at the start of a paragraph, after up to three spaces, as in Markdown. Input rules for inline formatting apply once you type the character after the closing delimiter, so typing `**bold** ` makes the text bold when you type the space. A delimiter escaped with a backslash, such as in `\*text\*`, doesn't apply formatting, and the backslash stays in the text. Delimiters after a backtick that isn't closed yet don't apply formatting or create links either, as they may be inside inline code. To format or link text after a literal backtick, escape the backtick or use a keyboard shortcut.

## Document structure

### `RootExtension`

The document itself. Every editor needs it.

- **ProseMirror node:** `doc`, containing one or more blocks.

### `ParagraphExtension`

Paragraphs. Every editor needs it in practice, and it [must come first](/guide/choosing-extensions#order).

- **ProseMirror node:** `paragraph`
- **HTML:** `<p>`

### `TextExtension`

Plain text. Every editor needs it.

- **ProseMirror node:** `text`

## Blocks

### `HeadingExtension`

ATX headings (`# Heading`) and setext headings (`Heading` underlined with `===` or `---`). Includes `ParagraphExtension` and `TextExtension`.

- **ProseMirror node:** `heading`, with the attribute `level` (1–6). Headings contain formatted text, but no images or line breaks.
- **HTML:** `<h1>`–`<h6>`
- **Input rules:** `# ` to `###### ` turns the paragraph into a heading of that level.
- **Keyboard shortcuts:**
  - `Shift-Mod-1` to `Shift-Mod-6` turn the current block into a heading of that level.
  - `Tab` and `Shift-Tab` increase and decrease the heading's level.
  - At the start of a heading, `#` increases its level and `Backspace` decreases it.
  - Decreasing the level of a level 1 heading turns it into a paragraph.

### `BlockquoteExtension`

Block quotes (`> quote`).

- **ProseMirror node:** `blockquote`, containing one or more blocks.
- **HTML:** `<blockquote>`
- **Input rules:** `> ` wraps the paragraph in a block quote.
- **Keyboard shortcuts:** `Mod->` wraps the selection in a block quote.

### `CodeBlockExtension`

Fenced (```` ``` ````, `~~~`) and indented code blocks. Includes `TextExtension`.

- **ProseMirror node:** `code_block`, containing text without formatting. Its attributes hold the info string of a fenced code block, such as ```` ```js title="a.js" ````:
  - `lang` is the language (`js`), or `null`.
  - `meta` is everything after it (`title="a.js"`), or `null`. It's kept as a plain string, and it's up to your app what it means. Markdown can't write a `meta` without a language, so it isn't saved until the code block has one.
- **HTML:** `<pre data-language="…" data-meta="…"><code class="language-…">`
- **Node view:** adds fields for editing the language and `meta` above the code. The arrow keys move between the code and the fields, and `Enter` or `Escape` returns to the code. The fields' text can be [translated](/guide/translating).
- **Input rules:**
  - ```` ``` ```` or `~~~`, optionally followed by a language, then a space or `Enter` turns the paragraph into a code block.
  - Four spaces turn the paragraph into a code block without a language.
- **Keyboard shortcuts:**
  - `Shift-Mod-\` turns the current block into a code block.
  - Pressing `Enter` three times at the end of a code block leaves it: the two empty lines are removed and a new paragraph starts below.
- **Commands:** `setCodeBlockLanguage(lang)` and `setCodeBlockMeta(meta)` set the language or the `meta` of the code block containing the selection. `null` or an empty string removes it.

### `HorizontalRuleExtension`

Horizontal rules, also called thematic breaks (`---`, `***`, `___`).

- **ProseMirror node:** `horizontal_rule`
- **HTML:** `<div><hr></div>`
- **Input rules:** `---`, `***` or `___` followed by `Enter` turns the paragraph into a horizontal rule.
- **Keyboard shortcuts:** `Mod-_` inserts a horizontal rule.

## Lists

In Markdown, a list is either tight or loose. A loose list has blank lines between its items, or between the blocks of an item, and is rendered with more space between them. Lists keep this in their `spread` attribute, which is `true` for a loose list. Each nested list has its own.

Some content can only be written as a loose list, such as an item with two paragraphs. A list with such content becomes loose on its own, so that the editor shows what the Markdown will say.

Two functions let you build a button for this:

- `setListSpread(spread)` is a command that makes the innermost list containing the selection loose (`true`) or tight (`false`). It doesn't apply when the list's content can't be tight.
- `listSpreadAt(state)` returns whether the list containing the selection is loose, or `null` outside a list.

All list items share the keyboard shortcuts:

- `Enter` starts a new item. In an empty item, it moves the item out to the outer list, or, at the end of a list that isn't nested, leaves the list.
- `Tab` nests the item in the previous one.
- `Shift-Tab` moves the item out to the outer list, or out of the list if it isn't nested.

### `UnorderedListExtension`

Bullet lists (`- item`, `* item`, `+ item`). Includes `ListItemExtension`.

- **ProseMirror node:** `bullet_list`, with the attribute `spread`.
- **HTML:** `<ul data-spread="…">`
- **Input rules:** `- `, `* ` or `+ ` wraps the paragraph in a bullet list.
- **Keyboard shortcuts:** `Shift-Mod-8` wraps the selection in a bullet list.

### `OrderedListExtension`

Ordered lists (`1. item`, `1) item`). Includes `ListItemExtension`.

- **ProseMirror node:** `ordered_list`, with the attributes `start` (the first item's number) and `spread`.
- **HTML:** `<ol start="…" data-spread="…">`
- **Input rules:** a number followed by `. ` wraps the paragraph in an ordered list starting at that number. If it continues the numbering of the list just above, it's added to that list instead.
- **Keyboard shortcuts:** `Shift-Mod-9` wraps the selection in an ordered list.

### `ListItemExtension`

The items of both bullet and ordered lists. Included by `UnorderedListExtension` and `OrderedListExtension`.

- **ProseMirror node:** `regular_list_item`, containing one or more blocks. It's in the `list_item` group, together with `task_list_item`.
- **HTML:** `<li>`

## Inline formatting

### `BoldExtension`

Bold text, called strong emphasis in Markdown (`**bold**`, `__bold__`).

- **ProseMirror mark:** `strong`
- **HTML:** `<strong>`
- **Input rules:** `**text**` and `__text__`. The underscores don't apply inside a word, such as in `foo__bar__baz`.
- **Keyboard shortcuts:** `Mod-b` toggles bold.

### `ItalicExtension`

Italic text, called emphasis in Markdown (`*italic*`, `_italic_`).

- **ProseMirror mark:** `em`
- **HTML:** `<em>`
- **Input rules:** `*text*` and `_text_`. The underscores don't apply inside a word, such as in `foo_bar_baz`.
- **Keyboard shortcuts:** `Mod-i` toggles italic.

### `InlineCodeExtension`

Code spans (`` `code` ``).

- **ProseMirror mark:** `code`. Text typed right after a code span isn't code.
- **HTML:** `<code>`
- **Input rules:** `` `text` ``, or text between longer backtick runs of equal length to include backticks (```` ``a`b`` ````).
- **Keyboard shortcuts:** `` Ctrl-` `` toggles inline code.

### `LinkExtension`

Inline links (`[text](https://example.com "title")`) and autolinks (`<https://example.com>`).

- **ProseMirror mark:** `link`, with the attributes `href` and `title`. Text typed right after a link isn't part of it.
- **HTML:** `<a href="…" title="…">`
- **Input rules:** `[text](url)`, `[text](url "title")` and autolinks (`<https://example.com>`, `<foo@bar.com>`). They apply when you type the closing `)` or `>`.
- **Link editor:** a [popover](#popover-editors) for editing the URL and title of the link at the cursor, opening it in a new tab and removing it. With text selected, `Mod-k` opens it to turn the text into a link. Only `http:`, `https:`, `mailto:` and relative URLs can be opened, so not, for example, `javascript:` ones.
- **Pasting a URL** over selected text links the text. Undo right after replaces the text with the URL instead, which needs the `history()` plugin from `prosemirror-history`. `Mod-Shift-v` always pastes the URL as text.
- **Links whose text is their URL**, such as `<https://example.com>`, keep the two the same: editing the text changes the URL along with it.
- **Keyboard shortcuts:** `Mod-k` opens the link editor.
- **Commands:**
  - `setLink({ href, title })` changes the link at the selection. Outside a link, it links the selected text, or inserts the URL as a link when nothing is selected. Leaving out `title` keeps the link's title.
  - `removeLink()` removes the link at the cursor, or every link in the selection. With [`ExtendedAutolinkExtension`](#extendedautolinkextension), a URL or an email address keeps the link to itself.
  - `openLinkEditor()` opens the link editor and focuses its URL field.
- **Options:**
  - `editor: false` turns off the link editor and `Mod-k`.
  - `linkOnPaste: false` turns off linking the selected text when pasting a URL.

### `LinkReferenceExtension`

Reference-style links (`[text][id]`, `[text][]`, `[text]`), whose address is given by a definition elsewhere in the document. Includes `DefinitionExtension` and `LinkExtension`.

There's no ProseMirror mark of its own: references are resolved into ordinary `link` marks when parsing, and come back out as inline links. See [Markdown output](/guide/markdown-output#output-style).

### `BreakExtension`

Hard line breaks (a line ending with two spaces or a `\`).

- **ProseMirror node:** `hard_break`, an inline node.
- **HTML:** `<br>`
- **Keyboard shortcuts:** `Shift-Enter` and `Mod-Enter` (also `Ctrl-Enter` on macOS) insert a line break. In a code block, they leave the code block instead.

## Images

### `ImageExtension`

Images (`![alt](image.png "title")`). Includes `ParagraphExtension`.

- **ProseMirror node:** `image`, an inline node with the attributes `src`, `alt` and `title`. Images can be dragged.
- **HTML:** `<img src="…" alt="…" title="…">`
- **Image editor:** a [popover](#popover-editors) for editing the URL, alt text and title of the selected image. On an image inside a link, the link editor shows too.
- **Node view:** keeps showing the old image while a new URL is being typed, so that partial URLs aren't loaded.
- **Keyboard shortcuts:** `Enter` on a selected image opens the image editor.
- **Commands:**
  - `setImage({ src, alt, title })` changes the selected image, or inserts one at the cursor. Leaving out `alt` or `title` keeps it.
  - `openImageEditor()` opens the image editor and focuses its URL field, for the selected image or for inserting a new one at the cursor.
- **Options:** `editor: false` turns off the image editor and its `Enter` shortcut.

Pasting and dropping image files isn't handled, because the files need to be uploaded somewhere first. To support it, upload the file in ProseMirror's `handlePaste` or `handleDrop`, then run `setImage({ src })` with its URL.

### `ImageReferenceExtension`

Reference-style images (`![alt][id]`), whose address is given by a definition elsewhere in the document. Includes `DefinitionExtension` and `ImageExtension`.

There's no ProseMirror node of its own: references are resolved into ordinary `image` nodes when parsing, and come back out as inline images.

### `DefinitionExtension`

Definitions (`[id]: https://example.com "title"`), for resolving reference-style links and images. Included by `LinkReferenceExtension` and `ImageReferenceExtension`.

There's no ProseMirror node: definitions aren't shown in the editor, and aren't written back out by `serialize`.

## Raw HTML

### `HTMLExtension`

HTML blocks (`<div>…</div>`, `<!-- comment -->`) and inline HTML (`<br>`, `<span>`). It's in neither bundle: without it, raw HTML is dropped when parsing. It doesn't set up remark, so add it next to `MarkdownExtension` or `GFMExtension`:

```ts
const pmu = new ProseMirrorUnified([new GFMExtension(), new HTMLExtension()]);
```

The HTML is kept as it was written, so that it comes back out unchanged, but it can't be edited. It's shown as its source text, never rendered. Inline HTML is kept tag by tag, so in `<b>text</b>`, the two tags are separate nodes and the text between them is ordinary text.

- **ProseMirror nodes:** `html_block` and `html_inline`, both with the attribute `value`, the raw HTML.
- **HTML:** `<pre><code>` for `html_block` and `<code>` for `html_inline`, with the raw HTML as their text.

## GFM extensions

These are included in `GFMExtension`, but not in `MarkdownExtension`. See [GitHub Flavored Markdown](/guide/gfm).

### `StrikethroughExtension`

Strikethrough text (`~~text~~`, `~text~`).

- **ProseMirror mark:** `strikethrough`
- **HTML:** `<s>`
- **Input rules:** `~~text~~` and `~text~`.

### `TableExtension`

Tables. Includes `ParagraphExtension`, and `TableHeaderRowExtension`, `TableRowExtension`, `TableHeaderExtension` and `TableCellExtension`, which provide the rows and cells and aren't useful on their own. See [Tables](/guide/gfm#tables) for what they can hold and how pasting into them works.

- **ProseMirror nodes:**
  - `table`, containing one `table_header_row` followed by any number of `table_row`s.
  - `table_header_row`, containing `table_header` cells, with the attribute `align` (`"left"`, `"center"`, `"right"` or `null`) for their column.
  - `table_row`, containing `table_cell`s.
- **HTML:** `<table>` with a `<tbody>`, the header in `<th>`s and other cells in `<td>`s, both with an `align` attribute.
- **Table editor:** a [popover](#popover-editors) for adding and deleting rows and columns, aligning columns and deleting the table.
- **Input rules:** `Enter` after a line starting and ending with `|`, such as `| a | b |`, turns it into the header of a new table.
- **Keyboard shortcuts:**
  - `Enter` moves to the cell below, and `Tab` and `Shift-Tab` to the next and previous cell. `Enter` and `Tab` add a row at the end of the table.
  - `ArrowLeft` and `ArrowRight` at a cell's edge move to the previous or next cell. With `Shift`, the arrow keys select cells.
  - `Backspace` and `Delete` empty the selected cells. `Backspace` at the start of the first cell selects the table, and a second one deletes it.
- **Commands:** except for `insertTable`, they act on the selected cells, or the one with the cursor.
  - `insertTable({ columns, rows })` inserts a table with `columns` columns (3 by default), and a header row followed by `rows` empty rows (2 by default).
  - `addTableRowBefore()` and `addTableRowAfter()` add a row above or below. Nothing can be added above the header row.
  - `addTableColumnBefore()` and `addTableColumnAfter()` add a column to the left or right.
  - `deleteTableRow()` and `deleteTableColumn()` delete the rows or columns. The header row and the last column can only be deleted with the whole table.
  - `deleteTable()` deletes the table.
  - `setTableColumnAlign(align)` aligns the columns to `"left"`, `"center"`, `"right"` or `null` (none).
  - `openTableEditor()` moves the focus to the table editor.
- **Options:** `editor: false` turns off the table editor.

To allow an inline node of your own in cells, add it to the `table_inline` group in its spec: `group: "inline table_inline"`. Its Markdown has to stay on one line.

::: warning
Tables are built on [`prosemirror-tables`](https://github.com/ProseMirror/prosemirror-tables), but don't use its commands that change a table's structure, such as `addRowBefore`, `deleteRow`, `mergeCells` or `toggleHeaderRow`. They don't know about the header row that GFM needs, and can break the table. Use the commands above instead. Don't add its `tableEditing()` plugin either, as `pmu.plugins()` already includes it.
:::

### `TaskListItemExtension`

Task list items (`- [ ] task`, `- [x] done`). Use it together with `UnorderedListExtension` or `OrderedListExtension`.

- **ProseMirror node:** `task_list_item`, with the attribute `checked`, containing a paragraph followed by any blocks. It's in the `list_item` group, so it can be mixed with regular items in one list.
- **HTML:** `<li data-checked="…">` containing a `<span>` with an `<input type="checkbox">`, followed by a `<div>` with the content.
- **Node view:** makes the checkbox clickable.
- **Input rules:** `[ ] ` or `[] ` at the start of a list item turns it into an unchecked task item, and `[x] ` or `[X] ` into a checked one.
- **Keyboard shortcuts:**
  - The [list item shortcuts](#lists). `Enter` starts a new, unchecked task item.
  - `Backspace` at the start of a task item turns it back into a regular list item.
  - `ArrowLeft` at the start of a task item (`ArrowRight` in right-to-left text) moves to its checkbox, where `Space` checks or unchecks it.

### `ExtendedAutolinkExtension`

Links written without angle brackets (`www.example.com`, `https://example.com`, `contact@example.com`). Use it together with `LinkExtension`.

These become ordinary `link` marks, so there's no ProseMirror mark of its own. They come back out as inline links, see [Markdown output](/guide/markdown-output#output-style).

- **Input rules:** typing a space or `Enter` after such a link turns it into one. Punctuation after the link, such as a final `.`, isn't included.
- **Removing links:** Markdown has no way to write such text without the link, so the link can't be removed from it, except by making it inline code.

## Popover editors

The link, image and table editors are popovers that show up when the cursor is in a link or a table, or an image is selected. They don't take the focus, so users can keep typing. They're part of `pmu.plugins()`, and don't show in a read-only editor.

- **Editing:** changes apply right away and are part of the editor's undo history.
- **Keyboard:** `Mod-k` moves to the link editor and `Enter` on a selected image to the image editor. For the table editor, bind `openTableEditor()` to a key of your choice. `Escape` returns to the document.
- **Several at once** that would overlap, as for a linked image, are stacked, each with its name as a heading.
- **Appearance:** the popovers need the [default stylesheet](/guide/styling) or your own CSS to show up next to what they edit. Their text can be [translated](/guide/translating).

To build your own UI instead, turn a popover off with its extension's `editor` option and use the extension's commands. With a [bundle](/reference/bundles#options), pass the option through it:

```ts
new GFMExtension({ link: { editor: false }, table: { editor: false } });
```
