# Extensions

Every Markdown construct is supported by its own extension. This page lists them all, with the ProseMirror node or mark each one provides, its input rules and keyboard shortcuts, and the HTML it renders in the editor.

The node and mark names are the ones in the schema returned by `pmu.schema()`, so you can use them with ProseMirror's commands, for example `toggleMark(schema.marks.strong)` or `setBlockType(schema.nodes.heading, { level: 2 })` from `prosemirror-commands` for a toolbar button.

In keyboard shortcuts, `Mod` is `Cmd` on macOS and `Ctrl` elsewhere.

Input rules that start a block (headings, lists, block quotes, …) work at the start of a paragraph, after up to three spaces, as in Markdown. Input rules for inline formatting apply once you type the character after the closing delimiter, so typing `**bold** ` makes the text bold when you type the space.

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
- **Input rules:** `# ` to `###### ` turns the paragraph into a heading of that level. `#` to `######` followed by `Enter` at the end of the line gives an empty heading and a new paragraph after it.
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

- **ProseMirror node:** `code_block`, with the attributes `lang` and `meta` (the language and the rest of a fenced code block's info string, ```` ```js title="a.js" ````, both `null` when absent). Code blocks contain text only, without formatting. The language never contains whitespace. Markdown can only write a `meta` after a language, so a code block without a language keeps its `meta` but leaves it out of the Markdown.
- **HTML:** `<pre class="prosemirror-remark-code-block" data-language="…" data-meta="…">` containing `<code class="language-…">`. `data-language` and the `language-*` class are left out when there's no language, and `data-meta` when there's no `meta`. Pasted HTML also takes the language from `data-lang` or a `language-*` or `lang-*` class on the `pre` or `code`, as other Markdown renderers and syntax highlighters write it, but never from the `lang` attribute, which is the text's natural language. Styled by the default stylesheet, `prosemirror-remark/style.css`.
- **Node view:** adds a non-editable tab, `<div class="prosemirror-remark-code-block-info">`, before the code, with two fields:
  - `<label class="prosemirror-remark-code-block-language">`, containing the label, "Language:" by default (in a `<span class="prosemirror-remark-code-block-language-label">`), and an `<input>` for the language. Typing in it changes the language, and clearing it removes the language. It can't contain whitespace: a space typed at the end of a language moves to the `meta` field.
  - `<label class="prosemirror-remark-code-block-meta">`, containing the label, "Meta:" by default (in a `<span class="prosemirror-remark-code-block-meta-label">`), and an `<input>` for the `meta`. Typing in it changes the `meta`, and clearing it removes the `meta`. Line endings in a `meta` are shown as spaces, and become spaces when it's edited. The default stylesheet greys out a `meta` in a code block without a language, which won't be saved to Markdown. `Backspace` at the start of the field moves to the end of the language field.

  `ArrowRight` at the end of the language field moves to the `meta` field, and at the end of the `meta` field to the start of the code. `ArrowLeft` at the start of the `meta` field moves to the language field, and at the start of the language field to the block above, if there is one. `Enter`, `Escape` and `ArrowDown` in either field go to the start of the code, and `ArrowUp` to the block above. In a right-to-left tab, `ArrowLeft` and `ArrowRight` swap. A field hidden by the app's styles is skipped. The labels and placeholders can be [translated](/guide/translating). A label translated to `""` is left out with its `<span>`, and the field's `<input>` gets an `aria-label` instead. In a read-only editor, the fields are read-only. Pass `pmu.nodeViews()` to your `EditorView` to enable it. In a right-to-left editor, set the direction of code blocks on the `pre`, not the `code`: the tab follows the `pre`'s direction and the block's square corner the `code`'s.
- **Input rules:**
  - ```` ``` ```` or `~~~`, optionally followed by a language, then a space or `Enter` at the end of the paragraph turns the paragraph into a code block. Text after a space, such as a `meta`, makes the paragraph ordinary text, so pressing `Enter` after it just starts a new paragraph. The line is read as CommonMark reads an opening fence, including backslash escapes and character references (```` ```c\# ```` is the language `c#`).
  - Four spaces turn the paragraph into a code block without a language.
  - While a paragraph is an opening fence, the inline formatting input rules don't apply in it, so a language like `foo_bar_baz` can be typed.
- **Keyboard shortcuts:**
  - `Shift-Mod-\` turns the current block into a code block.
  - Pressing `Enter` three times at the end of a code block leaves it: the two empty lines are removed and a new paragraph starts below.
  - `ArrowLeft` at the very start of a code block (`ArrowRight` in right-to-left code) moves to its `meta` field, and `ArrowUp` on its first line to its language field, when the node view is enabled.
- **Commands:**
  - `setCodeBlockLanguage(lang)` sets the language of the code block containing the selection, for example from a toolbar. `null` or an empty string removes the language, keeping the `meta`.
  - `setCodeBlockMeta(meta)` sets the `meta` of the code block containing the selection, keeping the language. `null` or an empty string removes the `meta`. It works without a language too, but Markdown can only carry the `meta` after one. The `meta` is an opaque string: conventions like `title="…"` are left to the app.

### `HorizontalRuleExtension`

Horizontal rules, also called thematic breaks (`---`, `***`, `___`).

- **ProseMirror node:** `horizontal_rule`
- **HTML:** `<div><hr></div>`
- **Input rules:** a paragraph containing only `---`, `***` or `___`, followed by `Enter` at its end, turns into a horizontal rule, with the cursor in a new paragraph after it.
- **Keyboard shortcuts:** `Mod-_` inserts a horizontal rule. It doesn't apply in a code block or a table cell.

## Lists

In Markdown, a list is either tight or loose. A loose list has blank lines between its items, or between the blocks of one of its items, and renders each item's text as a paragraph with its margins. Lists keep this in their `spread` attribute, rendered as `data-spread="true"` or `"false"`. Items don't have one: looseness belongs to the whole list, as in CommonMark, and each nested list has its own. The default stylesheet removes the margins of paragraphs directly in the items of a tight list, so it looks like rendered Markdown.

Some content can't be tight, such as an item with two paragraphs, which `Backspace` at the start of an item creates by joining it with the previous one. Writing it to Markdown needs a blank line, which makes the list loose. When an edit creates such content, or an editable editor is created with a document that has it (or a read-only one with it is made editable), the list becomes loose, so the editor shows what the Markdown will say. In the second case, this is a transaction that changes the document right after it's loaded, kept out of the undo history. It doesn't become tight again when that content is removed. This needs the plugins from `pmu.plugins()`.

Both kinds of lists share these commands, for example for a toolbar:

- `setListSpread(spread)` makes the list containing the selection loose (`true`) or tight (`false`). The list is the innermost one containing the whole selection, or a selected list, and lists nested in it keep their own looseness. It doesn't apply to making a list tight when its content can't be tight. A list with a single item containing a single block can be made loose, but Markdown can't say so: it's written as tight until it has a second item or block.
- `listSpreadAt(state)` returns whether the list containing the selection is loose, or `null` outside a list. A list whose content can't be tight counts as loose, even in a read-only editor, which doesn't make it loose.

All list items share the keyboard shortcuts:

- `Enter` starts a new item. In an empty item, it moves the item out to the outer list if the list is nested, leaves the list if the item is its last one, and, if the item is the list's only one, keeps the list and starts a new paragraph after it.
- `Tab` nests the item in the previous one.
- `Shift-Tab` moves the item out to the outer list, or out of the list if it isn't nested.

### `UnorderedListExtension`

Bullet lists (`- item`, `* item`, `+ item`). Includes `ListItemExtension`.

- **ProseMirror node:** `bullet_list`, with the attribute `spread`.
- **HTML:** `<ul class="prosemirror-remark-bullet-list" data-spread="…">`. Styled by the default stylesheet, `prosemirror-remark/style.css`.
- **Input rules:** `- `, `* ` or `+ ` wraps the paragraph in a bullet list.
- **Keyboard shortcuts:** `Shift-Mod-8` wraps the selection in a bullet list.

### `OrderedListExtension`

Ordered lists (`1. item`, `1) item`). Includes `ListItemExtension`.

- **ProseMirror node:** `ordered_list`, with the attributes `start` (the first item's number) and `spread`.
- **HTML:** `<ol class="prosemirror-remark-ordered-list" start="…" data-spread="…">`. Styled by the default stylesheet, `prosemirror-remark/style.css`.
- **Input rules:** a number of up to nine digits followed by `. ` wraps the paragraph in an ordered list starting at that number. If it continues the numbering of the list just above, it's added to that list instead.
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
- **Input rules:** `**text**` and `__text__`.
- **Keyboard shortcuts:** `Mod-b` toggles bold.

### `ItalicExtension`

Italic text, called emphasis in Markdown (`*italic*`, `_italic_`).

- **ProseMirror mark:** `em`
- **HTML:** `<em>`
- **Input rules:** `*text*` and `_text_`.
- **Keyboard shortcuts:** `Mod-i` toggles italic.

### `InlineCodeExtension`

Code spans (`` `code` ``).

- **ProseMirror mark:** `code`, marked as code in its spec. Text typed right after a code span isn't code.
- **HTML:** `<code>`
- **Input rules:** `` `text` ``, or text between longer backtick runs of equal length to include backticks (```` ``a`b`` ````). When the text both starts and ends with a space, one space is removed from each side (``` `` ` `` ``` is code `` ` ``). The text that's left can't start or end with whitespace.
- **Keyboard shortcuts:** `` Ctrl-` `` toggles inline code.

### `LinkExtension`

Inline links (`[text](https://example.com "title")`) and autolinks (`<https://example.com>`).

- **ProseMirror mark:** `link`, with the attributes `href` and `title`. Text typed right after a link isn't part of it.
- **Input rules:** `[text](url)` and `[text](url "title")`, including a URL in angle brackets (`[text](<a b>)`), and autolinks (`<https://example.com>`, `<foo@bar.com>`). Unlike the inline formatting rules, they apply when you type the closing `)` or `>`. They apply only if the text reads as a link in Markdown, so a URL with parentheses (`https://en.wikipedia.org/wiki/Foo_(bar)`) becomes a link at its last `)`, and an escaped `\[` or `\<`, an image (`![text](url)`) or inline HTML doesn't become one. The text between the brackets keeps its formatting. Escapes and character references in it are resolved as in Markdown, so `[a\]b](url)` links the text `a]b`. Reference-style links aren't converted.
- **Links whose text is their URL:** editing the text of an autolink (`<https://example.com>`, `<foo@bar.com>` or GFM's `www.example.com`) changes its URL along with it, in the same form, as long as the text is still a valid autolink. This needs the plugins from `pmu.plugins()`, and works with the link editor turned off too.
- **HTML:** `<a href="…" title="…">`
- **Link editor:** a popover for the link at the selection, shown above the link whenever the caret is inside it, without taking the focus from the text. It's inserted into the page right after the editor, outside the editable content:
  ```html
  <div class="prosemirror-remark-link-editor" role="group" aria-label="Link">
    <label class="prosemirror-remark-link-editor-href">
      <span class="prosemirror-remark-link-editor-href-label">URL:</span>
      <input type="text" inputmode="url" dir="ltr" placeholder="none" autocomplete="off" spellcheck="false">
    </label>
    <label class="prosemirror-remark-link-editor-title">
      <span class="prosemirror-remark-link-editor-title-label">Title:</span>
      <input type="text" dir="auto" placeholder="none" autocomplete="off">
    </label>
    <a class="prosemirror-remark-link-editor-open" href="…" target="_blank" rel="noopener noreferrer">Open</a>
    <button type="button" class="prosemirror-remark-link-editor-remove">Remove</button>
  </div>
  ```
  - Typing in a field changes the link right away, in the editor's undo history. Clearing the URL keeps the link (`[text]()`), and clearing the title removes it. Line endings and surrounding whitespace aren't saved in the URL.
  - With a selection that isn't a link, `Mod-k` opens the popover with empty fields, and typing a URL adds a link over the selection. Editing the URL never changes the link's text, except at an empty caret: there, typing a URL inserts it as a link, and further edits change the inserted text along with it until the popover is closed. The title field is disabled until there's a link.
  - "Open" links to the URL in a new tab, only for `http:`, `https:` and `mailto:` URLs and relative ones. For any other URL, such as `javascript:`, it has no `href` and `aria-disabled="true"`. "Remove" removes the link, or, as `removeLink()` does, the links within a selection.
  - `Mod-k` focuses the URL field. In the popover, `Enter`, `Escape` and `Mod-k` return to the text, `ArrowDown` moves from the URL to the title and `ArrowUp` back, and undo and redo use the editor's history.
  - The popover is hidden while neither the editor nor any of its popovers has the focus, and in a read-only editor. Where it would overlap another of the popovers, they're [stacked](#stacked-popovers).
  - The text shown above is the English default, and can be [translated](/guide/translating). A label translated to `""` is left out with its `<span>`, and the field's `<input>` gets an `aria-label` instead.
  - The default stylesheet, `prosemirror-remark/style.css`, places it above the link with margins from where it's inserted, which the popover sets as `--prosemirror-remark-link-editor-x` and `--prosemirror-remark-link-editor-y`, and keeps it within the editor's width. Without it, the popover is a plain block below the editor.
  - Turn it off with `new LinkExtension({ editor: false })`, for example to build your own link UI with the commands below. With a bundle, pass the option to it instead: `new GFMExtension({ link: { editor: false } })`. See [Bundle options](/reference/bundles#options).
- **Pasting a URL:** pasting a URL over a selection links the selection rather than replacing it. The pasted text, apart from surrounding whitespace, has to be a single URL: one GFM finds in text (`https://example.com`, `www.example.com` or `contact@example.com`), whether or not `ExtendedAutolinkExtension` is used, or any `http:`, `https:` or `mailto:` URL an autolink (`<…>`) allows, such as `mailto:contact@example.com` or a URL ending in punctuation. A URL in angle brackets, as in an autolink, counts too.
  - Undo right after leaves the URL pasted as text, and a plain-text paste (`Mod-Shift-v`) pastes it as text in the first place.
  - It pastes as usual where the selection has a link or inline code, or is a URL itself. A selection across several blocks is linked where links can be, as with `setLink()`. At an empty caret, the URL is pasted as usual: it becomes a link only as Markdown, such as with `ExtendedAutolinkExtension`.
  - Undo needs the editor's `history()` from `prosemirror-history`, a peer dependency.
  - Turn it off with `new LinkExtension({ linkOnPaste: false })`, or `{ link: { linkOnPaste: false } }` with a bundle.
- **Keyboard shortcuts:** `Mod-k` opens the link editor, also on a selected image inside a link. It isn't bound with the link editor turned off.
- **Commands:**
  - `setLink({ href, title })` sets the URL and title of the link at the selection. Outside a link, it adds a link over a non-empty selection, or inserts the URL as a link at an empty caret. With an empty URL, it doesn't apply outside a link. It never changes the text of an existing link. Leaving out `title` keeps the link's title. It doesn't apply where links can't be, such as in a code block.
  - `removeLink()` removes the link at the selection, or every link in a non-empty selection.
  - `openLinkEditor()` focuses the link editor's URL field. It doesn't apply where links can't be, or when the editor is turned off or read-only. When checked without a view, as menus do, it only checks whether it could apply.

### `LinkReferenceExtension`

Reference-style links (`[text][id]`, `[text][]`, `[text]`), whose address is given by a definition elsewhere in the document. Includes `DefinitionExtension` and `LinkExtension`.

There's no ProseMirror mark of its own: references are resolved into ordinary `link` marks when parsing, and come back out as inline links. See [Markdown output](/guide/markdown-output#output-style).

### `BreakExtension`

Hard line breaks (a line ending with two spaces or a `\`).

- **ProseMirror node:** `hard_break`, an inline node.
- **HTML:** `<br>`
- **Keyboard shortcuts:** `Shift-Enter` and `Mod-Enter` (also `Ctrl-Enter` on macOS) insert a line break. In a code block, they leave the code block instead. They do nothing in a table cell.

## Images

### `ImageExtension`

Images (`![alt](image.png "title")`). Includes `ParagraphExtension`.

- **ProseMirror node:** `image`, an inline node with the attributes `src`, `alt` and `title`. Images can be dragged.
- **HTML:** `<img src="…" alt="…" title="…">`
- **Image editor:** a popover for the selected image, shown above it whenever it's selected, without taking the focus from the editor. It's inserted into the page right after the editor, outside the editable content:
  ```html
  <div class="prosemirror-remark-image-editor" role="group" aria-label="Image">
    <label class="prosemirror-remark-image-editor-src">
      <span class="prosemirror-remark-image-editor-src-label">URL:</span>
      <input type="text" inputmode="url" dir="ltr" placeholder="none" autocomplete="off" spellcheck="false">
    </label>
    <label class="prosemirror-remark-image-editor-alt">
      <span class="prosemirror-remark-image-editor-alt-label">Alt text:</span>
      <input type="text" dir="auto" placeholder="none" autocomplete="off">
    </label>
    <label class="prosemirror-remark-image-editor-title">
      <span class="prosemirror-remark-image-editor-title-label">Title:</span>
      <input type="text" dir="auto" placeholder="none" autocomplete="off">
    </label>
  </div>
  ```
  - Typing in a field changes the image right away, in the editor's undo history. Clearing the URL keeps the image (`![alt](<>)`), and clearing the alt text or title removes it. The URL is saved as for links.
  - While the URL is typed, the image keeps showing the URL it was loaded with, so that partial URLs aren't fetched. It loads the new one when the URL field loses the focus. This needs the node view from `pmu.nodeViews()`, without which each URL is loaded as it's typed.
  - At an empty caret, `openImageEditor()` opens the popover with empty fields, and typing a URL inserts an image and selects it. Clearing the URL again removes that image. The alt text and title fields are disabled until there's an image.
  - There's no "Remove": `Backspace` or `Delete` removes the selected image.
  - `Enter` on a selected image focuses the URL field. In the popover, `Enter` and `Escape` return to the editor with the image selected, `ArrowDown` and `ArrowUp` move between the fields, and undo and redo use the editor's history.
  - On an image inside a link, the link editor shows too, [stacked](#stacked-popovers) with the image editor. `Mod-k`, in the editor or in the image editor, focuses its URL field, or adds a link to an image without one. For screen readers, the image editor has an `aria-describedby` with the link's URL ("Linked to: https://example.com"), in a `hidden` `<span class="prosemirror-remark-image-editor-linked-to">`.
  - The popover is hidden while neither the editor nor any of its popovers has the focus, and in a read-only editor. Where it would overlap another of the popovers, they're [stacked](#stacked-popovers). The default stylesheet places it as it places the link editor, with `--prosemirror-remark-image-editor-x` and `--prosemirror-remark-image-editor-y`.
  - The text shown above is the English default, and can be [translated](/guide/translating). A label translated to `""` is left out with its `<span>`, and the field's `<input>` gets an `aria-label` instead.
  - Turn it off with `new ImageExtension({ editor: false })`, or `{ image: { editor: false } }` with a bundle.
- **Pasting and dropping image files** isn't handled, as files need to be uploaded somewhere first. Handle it in your app, with `handlePaste` or `handleDrop` uploading the file and running `setImage({ src })` with its URL.
- **Keyboard shortcuts:** `Enter` on a selected image opens the image editor. It isn't bound with the image editor turned off.
- **Commands:**
  - `setImage({ src, alt, title })` sets the URL, alt text and title of the selected image. Leaving out `alt` or `title` keeps it. At an empty caret, it inserts an image and selects it, unless the URL is empty. It doesn't apply over a text selection or where images can't be, such as in a code block or inline code.
  - `openImageEditor()` focuses the image editor's URL field, on the selected image or at an empty caret. It doesn't apply where images can't be, or when the editor is turned off or read-only. When checked without a view, as menus do, it only checks whether it could apply.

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
- **HTML:** `<pre class="prosemirror-remark-html-block">` containing `<code>` for `html_block`, and `<code class="prosemirror-remark-html-inline">` for `html_inline`, with the raw HTML as their text. Copied as plain text, they give the raw HTML. Both are styled by the default stylesheet, `prosemirror-remark/style.css`.

## GFM extensions

These are included in `GFMExtension`, but not in `MarkdownExtension`. See [GitHub Flavored Markdown](/guide/gfm).

### `StrikethroughExtension`

Strikethrough text (`~~text~~`, `~text~`).

- **ProseMirror mark:** `strikethrough`
- **HTML:** `<s>`
- **Input rules:** `~~text~~` and `~text~`.

### `TableExtension`

Tables. Includes `ParagraphExtension`, and `TableHeaderRowExtension`, `TableRowExtension`, `TableHeaderExtension` and `TableCellExtension`, which provide the rows and cells and aren't useful on their own.

- **ProseMirror nodes:**
  - `table`, containing one `table_header_row` followed by any number of `table_row`s.
  - `table_header_row`, containing `table_header` cells, with the attribute `align` (`"left"`, `"center"`, `"right"` or `null`) for their column.
  - `table_row`, containing `table_cell`s.
  - Cells contain inline nodes in the `table_inline` group, which are `text`, `image` and `html_inline`. To allow your own inline node in cells, add the group to its spec: `group: "inline table_inline"`. When serialized, it has to stay on one line.
- **HTML:** `<table class="prosemirror-remark-table">` with a `<tbody>`, the header in `<th>`s with an `align` attribute, and other cells in `<td>`s. With `pmu.plugins()`, these get the `align` of their column too. Styled by the default stylesheet, `prosemirror-remark/style.css`.
- **Plugins:** `tableEditing()` from [`prosemirror-tables`](https://github.com/ProseMirror/prosemirror-tables) for cell selections, and the package's own, which handle keys, pasting and dropping in tables and keep every row as long as the header. They're part of `pmu.plugins()`, so don't add `tableEditing()` yourself.
- **Keyboard shortcuts:**
  - `Enter` in a cell moves to the cell below, adding a row after the last one. With a modifier, it does nothing.
  - `Tab` selects the content of the next cell, adding a row after the last one, and `Shift-Tab` that of the previous cell. In the first cell, `Shift-Tab` is left to the browser, so that the focus can leave the editor.
  - `ArrowLeft` and `ArrowRight` at a cell's edge move to the previous or next cell in reading order. Moving up and down, and out of the table, is left to ProseMirror, the browser and plugins such as `prosemirror-gapcursor`, wherever they're listed. With cells selected, the arrow keys put the caret in the cell the selection ends in.
  - `Shift` with an arrow key at a cell's edge selects the cells from it to the next one, or extends selected cells. At the table's edge, it does nothing.
  - `Backspace` at the start of a cell and `Delete` at its end do nothing, except that `Backspace` at the start of the first cell selects the table, so that a second one deletes it. With cells selected, they empty them.
  - `Shift` with an arrow key next to a table extends the selection over the whole table.
- **Table editor:** a popover with the commands below for the table with the selection, shown above the table whenever the selection is in it, without taking the focus from the text. It's inserted into the page right after the editor, outside the editable content:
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
  - Each button runs its command on the selected cells, as one step in the editor's undo history, and is disabled where the command doesn't apply. In a right-to-left table, "Add column left" adds the column after the selected cells, and "Add column right" before them.
  - The buttons are in labelled groups, for rows, columns and alignment. Each button's visible text is short, and its `aria-label` is its full name, such as "Add row above", since the same short text is in several groups.
  - The alignment buttons are toggle buttons: the one for the alignment of the selected columns is pressed, and none is pressed when they differ.
  - Clicking a button leaves the focus in the editor. A button focused from the keyboard keeps the focus, unless it becomes disabled: then the focus moves to the next enabled button. After "Delete table", the focus returns to the editor. `Tab` and `Shift-Tab` move between the buttons, `Escape` returns to the editor, and undo and redo use the editor's history.
  - In a cell with a link or an image, its editor shows too.
  - The popover is hidden while neither the editor nor any of its popovers has the focus, and in a read-only editor. Where it would overlap another of the popovers, they're [stacked](#stacked-popovers). The default stylesheet places it as it places the link editor, with `--prosemirror-remark-table-editor-x` and `--prosemirror-remark-table-editor-y`, but below the whole table where there's no room above it, and at the top of the visible area, over the table, where the table's bottom is out of sight too. There, it moves below the line being edited rather than cover it.
  - The text shown above is the English default, and can be [translated](/guide/translating). A group label translated to `""` is left out with its `<span>`, and the group gets an `aria-label` instead.
  - Turn it off with `new TableExtension({ editor: false })`, or `{ table: { editor: false } }` with `GFMExtension`.
- **Input rules:** `Enter` at the end of a paragraph that is a single line starting and ending with `|`, such as `| a | b |`, replaces it with a table with those header cells and an empty row, with the cursor in its first cell. A `|` in inline code doesn't separate cells.
- **Commands,** for example for a toolbar. Except for `insertTable`, they act on the cells of the selection, or the first cell of a selected table, and don't apply outside a table.
  - `insertTable({ columns, rows })` inserts a table with `columns` columns (3 by default), and a header row followed by `rows` empty rows (2 by default), with the cursor in its first cell. An empty paragraph with the cursor is replaced, and any other is split. It doesn't apply in a table, in a code block, or when `columns` isn't a whole number of at least 1 or `rows` isn't a whole number of at least 0.
  - `addTableRowBefore()` and `addTableRowAfter()` add an empty row above or below the selected cells. Nothing can be added above the header row.
  - `addTableColumnBefore()` and `addTableColumnAfter()` add an empty column left or right of the selected cells, without alignment.
  - `deleteTableRow()` deletes the rows of the selected cells. The header row can only be deleted with the whole table, and a table can be left with only the header row.
  - `deleteTableColumn()` deletes the columns of the selected cells, unless they're all of the table's columns.
  - `deleteTable()` deletes the table.
  - `setTableColumnAlign(align)` sets the alignment of the columns of the selected cells to `"left"`, `"center"`, `"right"` or `null` (none).
  - `openTableEditor()` focuses the table editor's first enabled button. It doesn't apply outside a table, or when the editor is turned off or read-only. When checked without a view, as menus do, it only checks whether the selection is in a table.

::: warning
Don't use the commands of `prosemirror-tables` that change a table's structure, such as `addRowBefore`, `deleteRow`, `mergeCells` or `toggleHeaderRow`. They don't know about the header row that GFM needs, so some split the table or leave it with an empty header, and others throw an error. Use the commands above instead.
:::

### `TaskListItemExtension`

Task list items (`- [ ] task`, `- [x] done`). Use it together with `UnorderedListExtension` or `OrderedListExtension`.

- **ProseMirror node:** `task_list_item`, with the attribute `checked`, containing a paragraph followed by any blocks. It's in the `list_item` group, so it can be mixed with regular items in one list.
- **HTML:** `<li class="prosemirror-remark-task-list-item" data-checked="…">` containing a non-editable `<span class="prosemirror-remark-task-list-item-checkbox">` with an `<input type="checkbox" aria-labelledby="…">`, followed by a `<div class="prosemirror-remark-task-list-item-content" id="…">` with the content. The checkbox is labelled by the content, so screen readers announce the item's text with it; the `id` is generated and unique within the page. Styled by the default stylesheet, `prosemirror-remark/style.css`.
- **Node view:** makes the checkbox clickable. `ArrowDown` and `ArrowRight` on the checkbox go to the start of the item's text, and `ArrowUp` and `ArrowLeft` to the block above, if there is one (in right-to-left text, `ArrowLeft` goes to the text and `ArrowRight` to the block above). Pass `pmu.nodeViews()` to your `EditorView` to enable it.
- **Input rules:** `[ ] ` or `[] ` at the start of a list item turns it into an unchecked task item, and `[x] ` or `[X] ` into a checked one. `Enter` instead of the space does the same, and the cursor stays in the item.
- **Keyboard shortcuts:**
  - The [list item shortcuts](#lists). `Enter` starts a new, unchecked task item.
  - `Backspace` at the start of a task item turns it back into a regular list item.
  - `ArrowLeft` at the very start of a task item (`ArrowRight` in right-to-left text) moves to its checkbox, where `Space` checks or unchecks it, when the node view is enabled.

### `ExtendedAutolinkExtension`

Links written without angle brackets (`www.example.com`, `https://example.com`, `contact@example.com`). Use it together with `LinkExtension`.

These become ordinary `link` marks, so there's no ProseMirror mark of its own. They come back out as inline links, see [Markdown output](/guide/markdown-output#output-style).

- **Input rules:** typing a space or `Enter` after such a link turns it into one. Punctuation that GFM leaves out of the link, such as a final `.` or a closing `)`, stays text. It doesn't apply to inline code or text that's already a link.

## Stacked popovers

The link, image and table editors that would overlap, as for a link in a table's header row, are stacked instead, as are the image and link editors whenever both show: the table editor first, then the image editor and the link editor, above the image or the link, or below it where there's no room for them above. The same order is used in the page, so `Tab` follows it.

While it's stacked, each popover starts with its name, which is its accessible name. Otherwise, that element is `hidden`:

```html
<span class="prosemirror-remark-link-editor-heading" aria-hidden="true">Link</span>
```
