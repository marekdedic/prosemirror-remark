import type { EditorView } from "prosemirror-view";

import { isRightToLeft } from "../utils/isRightToLeft";

// In viewport coordinates, as everything here
export interface BlockBox {
  bottom: number;
  top: number;
}

export interface Box extends BlockBox {
  left: number;
  right: number;
}

export interface MeasuredPopover {
  // Where the popover goes on its own
  box: Box;
  height: number;
  // The anchor's line
  line: BlockBox;
  // Moves the popover's start edge and its top there
  move(start: number, top: number): void;
  // The top of where popovers can be seen
  roomTop: number;
  rtl: boolean;
  // Whether the anchor, or any of its block, can be seen, rather than being
  // scrolled out of the editor or a container around it
  seen: boolean;
  // Where the start edge of popovers of the given width goes for the anchor
  startEdge(width: number): number;
  width: number;
}

// A block whose top edge the anchor is
export interface PopoverBlock {
  element: Element;
  // What the popover mustn't cover where it's over the block, such as the line
  // being edited
  keepClear: BlockBox | null;
}

// Measures a popover that goes above the anchor's line, or below it where
// there's no room above it in the viewport and the containers that clip it.
// For an anchor that's the top edge of a block element, which also gives the
// anchor's direction, below it would cover the block, so the popover goes
// below the block where that's in sight, and at the top of the visible area
// otherwise, as for a tall block, or below what it's to keep clear there.
// It's moved by margins from where it would be without them, which needs no
// positioned container, and kept within the editor's width where it fits.
export function measurePopover(
  view: EditorView,
  dom: HTMLElement,
  anchor: number,
  // The prefix of the custom properties the margins are passed in
  prefix: string,
  popoverBlock?: PopoverBlock,
): MeasuredPopover {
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
  const startEdge = (width: number): number => {
    const x = Math.max(
      distance(rtl ? bounds.right : bounds.left),
      Math.min(
        distance(anchorRtl ? coords.right : coords.left) -
          (anchorRtl === rtl ? 0 : width),
        distance(rtl ? bounds.left : bounds.right) - width,
      ),
    );
    return rtl ? start - x : start + x;
  };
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
  const top =
    popoverBlock === undefined || block === undefined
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
        );
  const edge = startEdge(rect.width);
  const target = block ?? coords;
  return {
    box: {
      bottom: top + rect.height,
      left: rtl ? edge - rect.width : edge,
      right: rtl ? edge : edge + rect.width,
      top,
    },
    height: rect.height,
    line: { bottom: coords.bottom, top: coords.top },
    move: (x, y): void => {
      dom.style.setProperty(`--${prefix}-x`, `${String(distance(x))}px`);
      dom.style.setProperty(
        `--${prefix}-y`,
        `${String(y - (rect.top - marginTop))}px`,
      );
    },
    roomTop: room.top,
    rtl,
    seen: clips.every(
      ({ box }) =>
        target.bottom > box.top &&
        target.top < box.bottom &&
        coords.right >= box.left &&
        coords.left <= box.right,
    ),
    startEdge,
    width: rect.width,
  };
}

export function overlap(a: Box, b: Box): boolean {
  return (
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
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
