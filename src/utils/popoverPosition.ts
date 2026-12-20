import type { EditorView } from "prosemirror-view";

import { isRightToLeft } from "./isRightToLeft";

// The vertical extent of a block, in viewport coordinates
export interface BlockBox {
  bottom: number;
  top: number;
}

// A block whose top edge the anchor is
export interface PopoverBlock {
  element: Element;
  // What the popover mustn't cover where it's over the block, such as the line
  // being edited
  keepClear: BlockBox | null;
}

interface Box {
  bottom: number;
  left: number;
  right: number;
  top: number;
}

// Moves a popover above the anchor's line, or below it where there's no room
// above it in the viewport and the containers that clip it.
// For an anchor that's the top edge of a block element, which also gives the
// anchor's direction, below it would cover the block, so the popover goes
// below the block where that's in sight, and at the top of the visible area
// otherwise, as for a tall block, or below what it's to keep clear there.
// It's moved by margins from where it would be without them, which needs no
// positioned container, and kept within the editor's width where it fits.
// Returns whether the anchor, or any of the block, can be seen, rather than
// being scrolled out of the editor or a container around it.
export function positionPopover(
  view: EditorView,
  dom: HTMLElement,
  anchor: number,
  // The prefix of the custom properties the margins are passed in
  prefix: string,
  popoverBlock?: PopoverBlock,
): boolean {
  // The popover narrows as its margin grows, so it's measured without one
  dom.style.setProperty(`--${prefix}-x`, "0px");
  const coords = view.coordsAtPos(anchor, 1);
  const rect = dom.getBoundingClientRect();
  const bounds = view.dom.getBoundingClientRect();
  const style = dom.ownerDocument.defaultView?.getComputedStyle(dom);
  const rtl = isRightToLeft(dom);
  const marginTop = pixels(style?.marginTop);
  const marginStart = pixels(rtl ? style?.marginRight : style?.marginLeft);
  // Distances along the line from the popover's place without margins
  const start = rtl ? rect.right + marginStart : rect.left - marginStart;
  const distance = (x: number): number => (rtl ? start - x : x - start);
  // The anchor's start is on the side its own text direction starts from.
  // Below text running the other way, the popover ends at its start.
  const anchorRtl = isRightToLeft(
    popoverBlock?.element ?? view.domAtPos(anchor).node,
  );
  const anchorX =
    distance(anchorRtl ? coords.right : coords.left) -
    (anchorRtl === rtl ? 0 : rect.width);
  const x = Math.max(
    distance(rtl ? bounds.right : bounds.left),
    Math.min(anchorX, distance(rtl ? bounds.left : bounds.right) - rect.width),
  );
  const clips = clipBoxes(view);
  const viewport = {
    bottom: dom.ownerDocument.defaultView?.innerHeight ?? Infinity,
    top: 0,
  };
  // The popover isn't inside the editor, so only the containers around both
  // limit where it can be seen
  const room = visibleBox(
    viewport,
    clips.filter((clip) => clip.element !== view.dom),
  );
  const above = coords.top - rect.height;
  const block = popoverBlock?.element.getBoundingClientRect();
  const y =
    (popoverBlock === undefined || block === undefined
      ? above >= room.top
        ? above
        : coords.bottom
      : blockY(
          block,
          popoverBlock.keepClear,
          coords,
          rect.height,
          room,
          visibleBox(viewport, clips),
        )) -
    (rect.top - marginTop);
  dom.style.setProperty(`--${prefix}-x`, `${String(x)}px`);
  dom.style.setProperty(`--${prefix}-y`, `${String(y)}px`);
  const seen = block ?? coords;
  return clips.every(
    ({ box }) =>
      seen.bottom > box.top &&
      seen.top < box.bottom &&
      coords.right >= box.left &&
      coords.left <= box.right,
  );
}

// Where the popover's top goes for an anchor that's the top edge of a block.
// It goes next to an edge only where the edge can be seen, which in an editor
// that scrolls itself also means within the editor.
function blockY(
  block: BlockBox,
  keepClear: BlockBox | null,
  coords: BlockBox,
  height: number,
  room: BlockBox,
  // Where the block can be seen
  visible: BlockBox,
): number {
  if (inside(coords.top, visible) && coords.top - height >= room.top) {
    return coords.top - height;
  }
  if (inside(block.bottom, visible) && block.bottom + height <= room.bottom) {
    return block.bottom;
  }
  return keepClear !== null &&
    keepClear.top < visible.top + height &&
    keepClear.bottom > visible.top
    ? keepClear.bottom
    : visible.top;
}

// The editor and the elements around it that clip their content, with the
// boxes their content can be seen in
function clipBoxes(
  view: EditorView,
): Array<{ box: Box; element: HTMLElement }> {
  const doc = view.dom.ownerDocument;
  const clips: Array<{ box: Box; element: HTMLElement }> = [];
  for (
    let element: HTMLElement | null = view.dom;
    element !== null && element !== doc.body;
    element = element.parentElement
  ) {
    const style = doc.defaultView?.getComputedStyle(element);
    if (style?.overflowX !== "visible" || style.overflowY !== "visible") {
      const rect = element.getBoundingClientRect();
      const left = rect.left + element.clientLeft;
      const top = rect.top + element.clientTop;
      clips.push({
        box: {
          bottom: top + element.clientHeight,
          left,
          right: left + element.clientWidth,
          top,
        },
        element,
      });
    }
  }
  return clips;
}

function inside(y: number, box: BlockBox): boolean {
  return y >= box.top && y <= box.bottom;
}

function pixels(value: string | undefined): number {
  const parsed = parseFloat(value ?? "");
  return Number.isNaN(parsed) ? 0 : parsed;
}

function visibleBox(viewport: BlockBox, clips: Array<{ box: Box }>): BlockBox {
  return {
    bottom: Math.min(viewport.bottom, ...clips.map(({ box }) => box.bottom)),
    top: Math.max(viewport.top, ...clips.map(({ box }) => box.top)),
  };
}
