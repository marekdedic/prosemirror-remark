# Styling the editor

The editor renders plain HTML elements (`p`, `h1`–`h6`, `strong`, `blockquote`, …), so it looks like whatever your page's CSS makes those elements look like. As with any ProseMirror editor, you should also load ProseMirror's own stylesheet, `prosemirror-view/style/prosemirror.css`.

## The default stylesheet

Some elements need more than a plain tag, such as code blocks, task lists, tables and the [popover editors](/reference/extensions#popover-editors). prosemirror-remark ships an optional stylesheet with sensible defaults for them:

```ts
import "prosemirror-remark/style.css";
```

There are no inline styles to fight, only classes starting with `prosemirror-remark-` and `data-*` attributes for state. To change something, load your own CSS after the default stylesheet:

```css
.prosemirror-remark-code-block > code {
  background: #1e1e2e;
  color: #cdd6f4;
}
```

You can also skip the default stylesheet and style everything yourself. The popover editors then show up as plain blocks below the editor.

## Content

These are the classes and state attributes of elements in the document. The [Extensions](/reference/extensions) page has the HTML of the other elements.

| Element | Selector | State |
| --- | --- | --- |
| Bullet list | `ul.prosemirror-remark-bullet-list` | `data-spread`: `"true"` for a [loose list](/reference/extensions#lists), `"false"` for a tight one |
| Ordered list | `ol.prosemirror-remark-ordered-list` | `data-spread`, as above |
| Task list item | `li.prosemirror-remark-task-list-item` | `data-checked`: `"true"` or `"false"` |
| – its checkbox | `span.prosemirror-remark-task-list-item-checkbox > input` | `:checked`, and `:disabled` in a read-only editor |
| – its content | `div.prosemirror-remark-task-list-item-content` | |
| Code block | `pre.prosemirror-remark-code-block > code` | `data-language` and `data-meta` on the `pre`, left out when empty. The `code` has the class `language-…` |
| Table | `table.prosemirror-remark-table` | `align` on the `th`s and `td`s |
| – its selected cells | `.prosemirror-remark-table .selectedCell` | |
| HTML block | `pre.prosemirror-remark-html-block > code` | |
| Inline HTML | `code.prosemirror-remark-html-inline` | |

A selected image, HTML block or inline HTML has ProseMirror's class `ProseMirror-selectednode`.

In a right-to-left editor, set the direction of code blocks on the `pre` rather than the `code`, so that the language field follows it too.

## Code block fields

The fields for a code block's language and `meta` are in a tab before the code:

```html
<pre class="prosemirror-remark-code-block" data-language="js">
  <div class="prosemirror-remark-code-block-info">
    <label class="prosemirror-remark-code-block-language">
      <span class="prosemirror-remark-code-block-language-label">Language:</span>
      <input type="text">
    </label>
    <label class="prosemirror-remark-code-block-meta">
      <span class="prosemirror-remark-code-block-meta-label">Meta:</span>
      <input type="text">
    </label>
  </div>
  <code class="language-js">…</code>
</pre>
```

In a read-only editor, the inputs are `:read-only`. A `meta` isn't saved while the code block has no language, which you can show by styling it under `.prosemirror-remark-code-block:not([data-language])`.

Hide a field you don't want with `display: none`. The keyboard navigation then skips it.

## Popover editors

The [popover editors](/reference/extensions#popover-editors) are inserted into the page right after the editor's element, not inside it, so selectors starting with `.ProseMirror` don't match them. These examples leave out attributes that don't matter for styling.

The link editor:

```html
<div class="prosemirror-remark-link-editor">
  <span class="prosemirror-remark-link-editor-heading" hidden>Link</span>
  <label class="prosemirror-remark-link-editor-href">
    <span class="prosemirror-remark-link-editor-href-label">URL:</span>
    <input type="text">
  </label>
  <label class="prosemirror-remark-link-editor-title">
    <span class="prosemirror-remark-link-editor-title-label">Title:</span>
    <input type="text">
  </label>
  <a class="prosemirror-remark-link-editor-open" href="…">Open</a>
  <button class="prosemirror-remark-link-editor-remove">Remove</button>
</div>
```

The image editor, `prosemirror-remark-image-editor`, has a heading and fields built the same way, with the suffixes `-src`, `-alt` and `-title`, and no buttons.

The table editor has a heading and groups of buttons:

```html
<div class="prosemirror-remark-table-editor">
  <span class="prosemirror-remark-table-editor-heading" hidden>Table</span>
  <span class="prosemirror-remark-table-editor-row">
    <span class="prosemirror-remark-table-editor-row-label">Row:</span>
    <button class="prosemirror-remark-table-editor-row-add-above">Add above</button>
    <button class="prosemirror-remark-table-editor-row-add-below">Add below</button>
    <button class="prosemirror-remark-table-editor-row-delete">Delete</button>
  </span>
  <span class="prosemirror-remark-table-editor-column">
    <span class="prosemirror-remark-table-editor-column-label">Column:</span>
    <button class="prosemirror-remark-table-editor-column-add-left">Add left</button>
    <button class="prosemirror-remark-table-editor-column-add-right">Add right</button>
    <button class="prosemirror-remark-table-editor-column-delete">Delete</button>
  </span>
  <span class="prosemirror-remark-table-editor-align">
    <span class="prosemirror-remark-table-editor-align-label">Align:</span>
    <button aria-pressed="true">None</button>
    <button aria-pressed="false">Left</button>
    <button aria-pressed="false">Center</button>
    <button aria-pressed="false">Right</button>
  </span>
  <button class="prosemirror-remark-table-editor-delete">Delete table</button>
</div>
```

### States

- **Hidden:** a popover that isn't shown has the `hidden` attribute, and so does the heading unless the popover is stacked with another one. If you set `display` on either, add a rule with `display: none` for `[hidden]`.
- **Disabled:** buttons and inputs that don't apply are `:disabled`. "Open" is a link, so for a URL that can't be opened it has `aria-disabled="true"` instead.
- **Pressed:** the button for the current alignment has `aria-pressed="true"`.

### Position

The default stylesheet places the popovers. If you don't use it, position them yourself with the distances each popover sets as custom properties, named after its class:

```css
.prosemirror-remark-link-editor {
  position: absolute;
  margin-inline-start: var(--prosemirror-remark-link-editor-x, 0);
  margin-top: var(--prosemirror-remark-link-editor-y, 0);
  z-index: 10;
}
```

Leave `top`, `left` and the other offsets unset, as the distances are from where the popover is inserted.

To replace a popover with your own UI rather than restyle it, [turn it off](/reference/extensions#popover-editors).
