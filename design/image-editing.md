# Design: adding and editing images

Status: accepted; implemented

## Problem

An `image` node can only come from loaded Markdown or pasted HTML. There's no way to insert an image, change its `src`, `alt` or `title`, or remove it while editing, short of the app building its own UI ([#1254](https://github.com/marekdedic/prosemirror-remark/issues/1254)). The link editing design (`design/link-editing.md`) leaves images out, and suggests they reuse the link popover.

## Goals

- Users can insert an image and change its URL, alternative text and title, without the app building any UI.
- Apps can do the same from their own UI (a toolbar button, a menu, a command palette).
- Typing an image's URL doesn't fetch every partial URL on the way.
- Rendering follows `design/custom-ui.md`: a documented DOM contract, defaults in `style.css`, and a UI that apps can turn off and replace.

## Non-goals

- Pasting and dropping image files. A file has no URL that a Markdown image could point to, and hosting it is up to the app. Until the follow-up ([#1297](https://github.com/marekdedic/prosemirror-remark/issues/1297)) is settled, an app does it in `handlePaste`/`handleDrop`: it uploads the file and then runs `setImage({ src })` at the caret.
- Image sizing, captions and alignment, which Markdown can't express.
- URL validation and previews, as for links.
- Reference-style images (`![a][id]`) as such. They're resolved into ordinary `image` nodes when parsed and written back as inline images, so editing them works as for any image. An unresolved reference has `src: ""`.
- A "Remove" button. A selected image is deleted with `Backspace` or `Delete`, like any selected node.
- An "Open" link to the image, as the link popover has.

## Why a popover, not controls in a node view

An image is an inline leaf node, so unlike a link, it can have a node view, and it's selected as a whole (`NodeSelection`). Its controls could live in that node view, as the code block's do, but they'd sit in the middle of a line of text: three fields wrapped around an inline `img` change the line's layout whenever the image is selected, and break caret movement around it. A popover next to the editor avoids both. It also shares the link popover's placement, focus handling, keys and look, so the two behave alike.

`ImageExtension` still gets a node view, but only to control when the image loads, see [Deferred loading](#deferred-loading).

## Design

### Schema and conversion

Unchanged. `image` keeps its attributes `src`, `alt` and `title`. `alt` stays plain text: the node can't hold formatting, and mdast's `alt` is plain text too, so formatting in `![*a*](b)` is already lost on parsing.

### The image at the selection

The selection is **on an image** when it's a `NodeSelection` of an `image` node. A text selection that spans an image isn't, since it may span other content too. An image **can be inserted** at an empty caret whose parent accepts an `image` node and where no mark with `code` in its spec applies, including stored marks (an image in inline code serializes to an empty code span). One helper, `imageAtSelection(state)`, finds the image and whether one can be set at all. The commands, the keymap and the popover all use it.

### Commands

```ts
export function setImage(attrs: {
  src: string;
  alt?: string | null;
  title?: string | null;
}): Command;
export function openImageEditor(): Command;
```

- **`setImage`:** sets the attributes of the selected image. An `alt` or `title` that's left out keeps its current value. At an empty caret, it inserts an image and selects it, so that the selection is on the image it added. An empty `src` inserts nothing: at a caret, the command doesn't apply, so a menu item for it is disabled. An image whose URL is cleared keeps its image. Values are normalised as in [Fields](#fields). When nothing would change, it applies but dispatches nothing. It doesn't apply over a non-empty text selection or where no image can be inserted, such as in a code block.
- **`openImageEditor`:** focuses the popover's URL field, see [Popover](#popover). Returns `false` where no image can be set, when the popover is turned off or the editor isn't editable. Called without a view, it checks whether an image can be set and whether the editor state has the popover's plugin.

There's no `removeImage`: `deleteSelection` removes a selected image.

### Keymap

`Enter` runs `openImageEditor` when the selection is on an image, and isn't handled otherwise. In an editable editor, it's handled on an image even when the popover can't take the focus. In a read-only editor, it's left alone. It's handled in a `keydown` DOM event handler rather than a keymap, since those run before every plugin's `handleKeyDown`, whatever the order of the plugins: the input rules that `prosemirror-unified` runs on `Enter` would otherwise replace the image along with the text before it (as `*a*` turning italic), and an extension that comes before `ImageExtension`, such as a list's `splitListItem`, would split the block. Without it, `Enter` on a selected image runs `splitBlock`, which deletes the image, which is rarely what was meant. There's no widely shared shortcut for inserting an image, as `Mod-K` is for links, so none is bound: apps bind `openImageEditor` to a key or a toolbar button of their choice.

### Popover

`ImageExtension` ships a plugin whose view draws the popover. It's on by default, see [Turning it off](#turning-it-off).

```html
<div class="prosemirror-remark-image-editor" role="group" aria-label="Image">
  <label class="prosemirror-remark-image-editor-src">
    <span class="prosemirror-remark-image-editor-src-label">URL:</span>
    <input type="text" inputmode="url" placeholder="none" spellcheck="false" autocomplete="off" dir="ltr">
  </label>
  <label class="prosemirror-remark-image-editor-alt">
    <span class="prosemirror-remark-image-editor-alt-label">Alt text:</span>
    <input type="text" placeholder="none" autocomplete="off" dir="auto">
  </label>
  <label class="prosemirror-remark-image-editor-title">
    <span class="prosemirror-remark-image-editor-title-label">Title:</span>
    <input type="text" placeholder="none" autocomplete="off" dir="auto">
  </label>
</div>
```

Like the link popover, it's a control in the sense of `design/custom-ui.md`, lives outside the editable content, and changes the document only through transactions.

The link popover's code that doesn't depend on links is shared: placement, tracking the focus of the editor and the popover, showing and hiding, and handing the focus back. It moves to a common base, and the placement function takes the custom property prefix.

#### Placement

The same as the link popover's, anchored at the image instead of the link's start: inserted right after `view.dom`, `position: absolute` at its static position and moved by margins, passed as `--prosemirror-remark-image-editor-x` and `--prosemirror-remark-image-editor-y`. It goes above the image's top edge, or below the image's line when there isn't room for it above. That's also where it goes for a tall image at the top of the editor. At an empty caret, before an image exists, it's anchored at the caret.

#### When it shows

- **Shown, unfocused,** whenever the editor has focus and the selection is on an image. Focus stays in the editor, so `Backspace` deletes the image and the arrow keys move off it as usual.
- **Focused,** after `Enter` on a selected image or `openImageEditor`, or when the user clicks or tabs into it. Focusing it selects the URL field's text. `openImageEditor` at an empty caret shows it at the caret with empty fields, to insert an image.
- **Hidden** under the same rules as the link popover: when focus leaves both the editor and the popover, when the selection is no longer on an image (unless the popover has focus and is inserting one), and in an editor that isn't editable. When no image can be set at the selection while it has the focus, it gives the focus back to the editor.

#### Fields

**Every edit is committed** with the same transactions as `setImage`, as in the link popover, so there's a single undo history.

- **URL:** like the link URL: `dir="ltr"`, `inputmode="url"`, surrounding whitespace and line endings never saved, pasted text trimmed whole, and a typed trailing space kept in the field but not saved. At an empty caret, the first edit inserts an image with that URL and selects it. Clearing the field removes the image the popover has just inserted, keeping the focus and the caret where it was, so typing a new URL inserts a new image there. The popover remembers that image in its plugin state, mapped through every change, until it loses the focus. Clearing the URL of any other image keeps the image, as `![alt](<>)`.
- **Alt text:** comes right after the URL, since it's what screen readers read and what shows when the image doesn't load. `dir="auto"`. An empty value becomes `null`. Line endings are shown as spaces and kept until the field is edited, as in the link title.
- **Title:** as the link title.
- Alt text and title are disabled while the selection isn't on an image, since only the URL field inserts one. When that happens while one of them has the focus, as when undoing the image just inserted, the focus moves to the URL field first.

#### Deferred loading

`toDOM` renders `<img src="…">`, so each keystroke in the URL field would make the browser fetch the partial URL (`h`, `ht`, `htt`, …, relative to the page) and show a broken image in between. The document is still committed on every keystroke, but what's shown is deferred:

- `ImageExtension` provides a node view, `ImageView`. It renders the same `img`, with the same attributes, as `toDOM`. It updates in place when the node changes.
- When the popover changes an image's URL, it records the image's position in its plugin state, mapped through every change. While the image is recorded, the view updates every attribute except `src`, which keeps the URL it was last loaded with. A new image starts without a `src` attribute. The record also keeps the `src` an existing image showed before its URL was typed, so that a view of it that ProseMirror builds meanwhile, as when the image's marks change, shows that rather than nothing. So does a view that ProseMirror moves to the image from another image it showed, as when one change removes the image before it and changes it: the view keeps its `src` only while it already showed the deferred image. The plugin state also holds the image node at that position, and the view compares its own node to it rather than its position, since prosemirror-view updates a node view before it removes the views in front of it, so the position can still count content that's being removed. The view reads the plugin state when it's updated, which ProseMirror does after setting the new state.
- When the URL field loses the focus, including by `Enter` or `Escape`, the popover clears the record with a transaction that only carries a meta. A transaction that doesn't change the image doesn't update its view, so the popover asks the view to show the current `src` from its own `update`, once the state without the record is applied, since an app may apply a transaction later than it's dispatched. It finds the image by its node. Each edit makes a new version of the image node, so the record also counts how often deferring started, and the popover looks for the released image only when deferring ends or starts on another image, not on every keystroke.
- The record survives the image being deleted, as by an undo, so that a redo, which inserts the image where it was, doesn't load the URL that was being typed. While the image is deleted, the record is marked as absent, and it's present again only when a change inserts an image at its position, not when another image ends up there, such as one that came right after the deleted image. An image that a change replaces as a whole, as `setNodeMarkup` does, counts as inserted at the same position, so it stays recorded. Clearing the URL of the image the popover inserted deletes it the same way, so an undo brings it back still deferred, and clearing the URL again removes it again.
- When the popover is destroyed, as when the state is reconfigured without its plugin or replaced by a new one, it shows the current `src` of the image it deferred, which nothing else would. The new state's document may have changed too, so it finds the image by its node rather than its position. A new state that still defers the image keeps it deferred, until the new popover releases it. A new popover that finds an image still deferred, as when the plugin views are recreated, shows its `src` too.
- A node decoration would carry the flag to the view without the plugin state, but `Decoration` is a value from `prosemirror-view`, which this package only uses for types and doesn't depend on.

This is display only: the document, the Markdown and the clipboard (which use `toDOM`) always carry the current `src`. Apps that don't pass `pmu.nodeViews()` to the editor, or replace the `image` node view, get each URL loaded as it's typed.

#### Linked images

**To be replaced by `design/popover-stacking.md`,** which isn't implemented yet: both popovers will show, stacked. Until then:

An image can be inside a link (`[![alt](src)](href)`). When it's selected, the selection is both on an image and in a link, as `linkAtSelection` sees it. Two unfocused popovers at the same place would cover each other, so:

- Only the image popover shows unfocused: the link popover doesn't show unfocused on a selected image while the image popover is on. With the image popover turned off, the link popover shows as for any selection in a link.
- `Mod-K` opens the link popover as usual, on the selected image as on any selection in a link. The image popover then hides, since neither the editor nor the image popover has the focus.
- `Mod-K` in the image popover returns the focus to the editor and opens the link popover, so the link can be edited from there without a detour.

#### Keys

| Where | Key | Does |
|---|---|---|
| editor, image selected | `Enter` | focuses the URL field, with its text selected |
| a field | `Enter`, `Shift-Enter`, `Escape` | returns focus to the editor, with the image selected |
| a field | `Mod-K` | returns focus to the editor and opens the link popover, if there's one; otherwise does nothing, so that the browser doesn't take the key |
| URL field | `ArrowDown` | focuses the alt text field |
| alt text field | `ArrowUp`, `ArrowDown` | focuses the URL or the title field |
| title field | `ArrowUp` | focuses the alt text field |
| any control | `Tab`, `Shift-Tab` | moves between the controls, in DOM order |

Undo and redo go to ProseMirror, and other keys with modifiers are left to the field, as in the link popover.

#### Accessibility

The popover is a `group` named "Image", not a `dialog`, for the same reasons as the link popover. Each field is named by its visible label. The visible texts are hard-coded English, see [#1180](https://github.com/marekdedic/prosemirror-remark/issues/1180).

### Turning it off

```ts
new ImageExtension({ editor: false });
```

drops the popover plugin and the `Enter` binding, keeping the commands and the node view (which then never defers anything). As for `LinkExtension`, passing a configured `ImageExtension` alongside a bundle needs [prosemirror-unified#1065](https://github.com/marekdedic/prosemirror-unified/issues/1065), until which it has to come after the bundle.

### Default stylesheet

`style.css` styles the image popover like the link popover, with the selectors grouped with the link popover's rather than repeated. The disabled alt text and title fields look as in the link popover.

## Testing

- **Commands:** `setImage` on a selected image, at a caret, with left-out `alt` and `title`, with an unchanged value, an empty `src`, over a text selection, in a code block and in inline code. `openImageEditor` with and without a view, and with `editor: false`.
- **Round trip:** a table of awkward URLs, alt texts and titles (spaces, `<`, `>`, `[`, `]`, parentheses, backslashes, line endings, non-ASCII) survives `setImage` and a Markdown round trip.
- **Popover:** shows and hides with the selection and the focus, `Enter` on a selected image, inserting at a caret with live commits, `Escape` before any edit leaves the document unchanged, clearing the URL of an inserted image and of an existing one, the keys in the table, undo from a field, linked images with `Mod-K`, and `editor: false`.
- **Deferred loading:** the `img`'s `src` doesn't change while the URL field has the focus and does once it loses it, alt text and title update right away, and `toDOM` output is unaffected.
- **Placement** is tested with the layout mocked, as jsdom has none, as for the link popover: above the image, below a tall image without room above it, and at the caret before an image is inserted.
- **Bundles:** `Enter` on an image in `MarkdownExtension` and `GFMExtension`, and on a linked image.

## Decisions

1. **A popover from a plugin view,** shared with the link popover, not controls in the image's node view.
2. **On by default,** with `editor: false` to turn it off.
3. **Every edit is committed live,** but the image loads its new URL only once the URL field loses the focus.
4. **`Enter` on a selected image opens the popover.** No global shortcut for inserting images.
5. **Alt text comes right after the URL.**
6. **No "Remove" button.** A selected image is deleted like any node.
7. **On a linked image, the image popover shows; `Mod-K` opens the link popover.** To be replaced by stacking both, see `design/popover-stacking.md`.
8. **Pasted and dropped files are left to apps** for now.
