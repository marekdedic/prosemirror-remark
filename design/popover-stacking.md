# Design: stacking the popovers

Status: accepted; implemented

## Problem

Before this design, the link, image and table popovers (`design/link-editing.md`, `design/image-editing.md`, `design/tables.md`) were placed independently, so when several applied at once, they could cover each other ([#1299](https://github.com/marekdedic/prosemirror-remark/issues/1299)):

- On a linked image, only the image popover showed. Nothing in it said that the image was linked, and the link could only be edited with `Mod-K`, which touch keyboards don't have.
- For a link in a table's first row, the table popover covered the link popover, so its controls couldn't be clicked. In a narrow editor, where the table popover wraps, that also happened in the second row.

## Goals

- Every popover that applies at the selection shows, and none covers another.
- One mechanism for all the popovers, whichever of them are turned on.

## Non-goals

- One combined popover for linked images. It would have to duplicate the link popover's handling of link ranges.
- A control for adding a link to an image that has none. It stays on `Mod-K`, and an app can run `openLinkEditor` from its own button.

## Design

### When popovers show

- Each popover shows by its own rules, but focus is shared: the popovers for the selection stay visible while the editor or any popover has the focus. Otherwise, clicking into one would hide the others and move it.
- On a linked image, both the image and the link popover show.
- A popover with nothing to edit at the selection still shows only while it has the focus itself. So `Mod-K` on an image without a link adds the empty link popover to the image popover.
- What a popover does when it loses the focus, such as loading an image's deferred `src` or forgetting the text it inserted, still depends only on its own focus.

### When they stack

Popovers stack only when they would overlap. Otherwise each stays where its own design puts it, such as the table popover above the table and the link popover above a link further down.

- Overlap is decided from where each popover would be on its own, without its heading, so that stacking can't change the decision.
- The image and link popovers always stack when both show, also when the link starts on an earlier line than the image, or out of sight.
- A stack that would overlap another popover takes it in too.

### Placement

- **Order:** table, image, link, from top to bottom, both above and below the target.
- **Target:** the image if the image popover is in the stack, otherwise the link. The stack goes right above the target's line, or below the line when the whole stack doesn't fit above, by the same rules as a single popover.
- **Along the line:** the popovers share one start edge, at the target's start, moved back so that the widest one stays within the editor where it fits.
- **DOM order** is the same, whatever the order of the plugins, so that `Tab` follows what's shown.

### Headings

The fields of the image and link popovers have the same labels ("URL", "Title"). While a popover is in a stack, it shows its name at its start:

```html
<span class="prosemirror-remark-link-editor-heading" aria-hidden="true">Link</span>
```

The text is the popover's accessible name (`linkEditor`, `imageEditor`, `tableEditor` in `Texts`), so there are no new texts for it. It's hidden from assistive technology, where the `aria-label` of the `group` already says it. Outside a stack, it's `hidden`.

### Accessibility

`Enter` on a linked image goes to the image popover, so its `group` gets a description with the link's URL ("Linked to: …", with the new text `imageLinkedTo`), unless the URL is empty. It doesn't depend on whether the link popover is on. The link popover follows it in the `Tab` order. Nothing is announced when the popovers appear, as before.

### Implementation

The popovers of an editor register in a shared registry, keyed by the `EditorView`, that tracks their focus and places them together. Each keeps its own plugin, element, custom properties and `editor: false`, so replacing or turning off one doesn't affect the others.

## Testing

- **Showing:** a linked image, moving the focus between the editor and each popover, `Mod-K` on linked and unlinked images, and each popover turned off.
- **Placement,** with the layout mocked: overlapping and separate popovers, all three in one stack, no room above, a stack taking in another popover, right-to-left text.
- **DOM:** the order for any order of plugins, headings only in a stack, and the description.
- **In Chromium:** a link and a linked image in a table's first two rows, at 375px and 800px wide, with every control clickable.

## Decisions

1. **Stack the popovers,** rather than combining them, showing only one, or linking from one to another.
2. **Only when they would overlap.**
3. **Table, image, link,** from top to bottom.
4. **Headings only in a stack.**
5. **No control for adding a link to an image.**
