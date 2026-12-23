import type { EditorView } from "prosemirror-view";

import type { EditorPopover } from "./EditorPopover";

import { type Box, type MeasuredPopover, overlap } from "./popoverPosition";

interface PlacedPopover {
  measured: MeasuredPopover;
  popover: EditorPopover;
}

// From top to bottom, and in the DOM, so that Tab follows what's shown
const order = [
  "prosemirror-remark-table-editor",
  "prosemirror-remark-image-editor",
  "prosemirror-remark-link-editor",
];

// These always stack, at the image, as the link may start far from it
const pair = order.slice(1);

const stacks = new WeakMap<EditorView, PopoverStack>();

// The popovers of one editor. They show while the editor or any of them has
// the focus, and are stacked where they would cover each other.
export class PopoverStack implements EventListenerObject {
  // Tracked from focus events, since while focus moves between the editor and
  // a popover, neither has it
  private editorFocused: boolean;
  private popovers: Array<EditorPopover> = [];
  // Whether all the popovers are being rendered, to place them once
  private rendering = false;
  private readonly view: EditorView;

  private constructor(view: EditorView) {
    this.view = view;
    this.editorFocused = view.hasFocus();
    // The editor may be in another window, e.g. an iframe
    const doc = view.dom.ownerDocument;
    // The class handles these events itself, see handleEvent
    view.dom.addEventListener("focus", this);
    view.dom.addEventListener("blur", this);
    doc.defaultView?.addEventListener("resize", this);
    doc.defaultView?.addEventListener("focus", this);
    // Scrolling any container, which doesn't bubble
    doc.addEventListener("scroll", this, { capture: true, passive: true });
  }

  public static find(
    view: EditorView,
    className: string,
  ): EditorPopover | undefined {
    return stacks
      .get(view)
      ?.popovers.find((popover) => popover.className === className);
  }

  public static forView(view: EditorView): PopoverStack {
    let stack = stacks.get(view);
    if (stack === undefined) {
      stack = new PopoverStack(view);
      stacks.set(view, stack);
    }
    return stack;
  }

  public add(popover: EditorPopover): void {
    this.popovers = [...this.popovers, popover].sort(
      (a, b) => order.indexOf(a.className) - order.indexOf(b.className),
    );
  }

  // The editor may be put in the page after it's created
  public attach(): void {
    const parent = this.view.dom.parentNode;
    if (parent === null) {
      return;
    }
    let previous: Node = this.view.dom;
    for (const { dom } of this.popovers) {
      if (dom.parentNode !== parent) {
        parent.insertBefore(dom, previous.nextSibling);
      }
      previous = dom;
    }
  }

  // Focus moving into a popover mustn't hide the popovers on the way
  public focusMovesTo(target: Node | null): void {
    for (const popover of this.popovers) {
      if (popover.dom.contains(target)) {
        popover.popoverFocused = true;
      }
    }
  }

  // The editor's focus and blur, the window's focus and resize, and scrolling
  // in the document
  public handleEvent(e: Event): void {
    switch (e.type) {
      case "blur":
        this.editorFocused = false;
        this.focusMovesTo((e as FocusEvent).relatedTarget as Node | null);
        this.render();
        break;
      case "focus":
        if (e.currentTarget === this.view.dom) {
          this.editorFocused = true;
          for (const popover of this.popovers) {
            if (!popover.popoverFocused) {
              popover.endEditing();
            }
          }
          this.render();
        } else {
          this.handleWindowFocus();
        }
        break;
      case "resize":
        this.render();
        break;
      // Also while a target scrolled out of sight hides its popover
      case "scroll":
        if (this.popovers.some((popover) => popover.followsScroll())) {
          this.render();
        }
        break;
      default:
    }
  }

  public hasFocus(): boolean {
    return (
      this.editorFocused ||
      this.popovers.some(({ popoverFocused }) => popoverFocused)
    );
  }

  public place(): void {
    if (this.rendering) {
      return;
    }
    const shown = this.popovers.filter(({ dom }) => dom.hidden === false);
    // One that hasn't been rendered for the state yet, as while the editor
    // updates its plugin views in turn, places them all once it is
    if (shown.some((popover) => !popover.isCurrent())) {
      return;
    }
    // Whether they overlap is decided without the headings, which only show
    // in a stack and would otherwise change the answer
    for (const { heading } of this.popovers) {
      heading.hidden = true;
    }
    const placed: Array<PlacedPopover> = [];
    for (const popover of shown) {
      const measured = popover.measure();
      const besideImage =
        pair.includes(popover.className) &&
        placed.some((other) => pair.includes(other.popover.className));
      measured.move(measured.startEdge(measured.width), measured.box.top);
      // A target scrolled out of sight takes its popover with it, unless the
      // popover has the focus, which hiding it would drop
      if (measured.seen || popover.popoverFocused || besideImage) {
        placed.push({ measured, popover });
      } else {
        popover.dom.hidden = true;
      }
    }
    const paired = placed.filter(({ popover }) =>
      pair.includes(popover.className),
    );
    // Of three popovers, those that overlap always make a single stack
    let stacked =
      paired.length === pair.length
        ? paired
        : placed.filter((a) =>
            placed.some(
              (b) => a !== b && overlap(a.measured.box, b.measured.box),
            ),
          );
    let previousLength = 0;
    // The stack may reach a popover that none of its popovers did
    while (stacked.length > previousLength) {
      previousLength = stacked.length;
      const box = stackPopovers(stacked.map(({ popover }) => popover));
      const current = stacked;
      stacked = placed.filter(
        (item) => current.includes(item) || overlap(item.measured.box, box),
      );
    }
  }

  public remove(popover: EditorPopover): void {
    this.popovers = this.popovers.filter((other) => other !== popover);
    if (this.popovers.length > 0) {
      return;
    }
    const doc = this.view.dom.ownerDocument;
    this.view.dom.removeEventListener("focus", this);
    this.view.dom.removeEventListener("blur", this);
    doc.defaultView?.removeEventListener("resize", this);
    doc.defaultView?.removeEventListener("focus", this);
    doc.removeEventListener("scroll", this, true);
    stacks.delete(this.view);
  }

  public render(): void {
    this.rendering = true;
    try {
      for (const popover of this.popovers) {
        popover.render();
      }
    } finally {
      this.rendering = false;
    }
    this.place();
  }

  // Back from another window, or from the page around an editor in an iframe,
  // a popover that no longer has the focus has lost it for good
  private handleWindowFocus(): void {
    const lost = this.popovers.filter(
      ({ dom, popoverFocused }) =>
        popoverFocused && !dom.contains(this.view.root.activeElement),
    );
    for (const popover of lost) {
      popover.endEditing();
    }
    if (lost.length > 0) {
      this.render();
    }
  }
}

// Stacks the popovers above the line of the image, or of the link without an
// image popover, or below it where the whole stack doesn't fit above.
// Returns the box the stack takes.
function stackPopovers(popovers: Array<EditorPopover>): Box {
  for (const { heading } of popovers) {
    heading.hidden = false;
  }
  const measured = popovers.map((popover) => popover.measure());
  // Only the table popover can come before the image's or the link's
  const target =
    measured[
      popovers[0].className === "prosemirror-remark-table-editor" ? 1 : 0
    ];
  const width = Math.max(...measured.map((item) => item.width));
  const height = measured.reduce((sum, item) => sum + item.height, 0);
  const above = target.line.top - height;
  const top = above >= target.roomTop ? above : target.line.bottom;
  const start = target.startEdge(width);
  let y = top;
  for (const item of measured) {
    item.move(start, y);
    y += item.height;
  }
  return target.rtl
    ? { bottom: y, left: start - width, right: start, top }
    : { bottom: y, left: start, right: start + width, top };
}
