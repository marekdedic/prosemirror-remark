import type { EditorState, PluginView } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

import { isCompositionKey } from "./ControlField";
import { isHistoryKey } from "./modShortcut";
import { focusControlInput } from "./nodeViewControl";
import { type PopoverBlock, positionPopover } from "./popoverPosition";

// A popover for editing what's at the selection, drawn by a plugin view right
// after the editor. It shows while the editor or the popover has the focus and
// there's something to edit, and follows the selection.
export abstract class EditorPopover implements EventListenerObject, PluginView {
  protected destroyed = false;
  protected readonly dom: HTMLElement;
  // Whether the editor or the popover has the focus. Tracked from focus
  // events, since while focus moves between them, neither has it.
  protected editorFocused: boolean;
  protected popoverFocused = false;
  protected readonly view: EditorView;
  private readonly className: string;
  // The state the target was found in, to find it only when the document or
  // the selection changes
  private targetState: EditorState | null = null;

  protected constructor(view: EditorView, className: string, label: string) {
    this.view = view;
    this.className = className;
    this.editorFocused = view.hasFocus();
    // The editor may be in another window, e.g. an iframe
    const doc = view.dom.ownerDocument;

    this.dom = doc.createElement("div");
    this.dom.setAttribute("class", className);
    this.dom.setAttribute("role", "group");
    this.dom.setAttribute("aria-label", label);
    this.dom.hidden = true;
    // Clicking a button or a link doesn't take the focus from the editor,
    // which would hide the popover before the click, as Safari doesn't focus
    // buttons
    this.dom.addEventListener("mousedown", (e) => {
      const target = e.target as Element | null;
      if (target?.closest("input") === null) {
        e.preventDefault();
      }
    });
    this.dom.addEventListener("keydown", (e) => {
      this.handlePopoverKeyDown(e);
    });
    this.dom.addEventListener("focusin", () => {
      this.popoverFocused = true;
      this.render();
    });
    this.dom.addEventListener("focusout", (e) => {
      // Switching to another window changes nothing, as the browser gives
      // the focus back to the field
      if (
        !this.dom.contains(e.relatedTarget as Node | null) &&
        doc.hasFocus()
      ) {
        this.popoverFocused = false;
        this.forget();
        this.render();
      }
    });

    // The class handles these events itself, see handleEvent
    view.dom.addEventListener("focus", this);
    view.dom.addEventListener("blur", this);
    doc.defaultView?.addEventListener("resize", this);
    doc.defaultView?.addEventListener("focus", this);
    // Scrolling any container, which doesn't bubble
    doc.addEventListener("scroll", this, { capture: true, passive: true });
  }

  public destroy(): void {
    const doc = this.view.dom.ownerDocument;
    this.view.dom.removeEventListener("focus", this);
    this.view.dom.removeEventListener("blur", this);
    doc.defaultView?.removeEventListener("resize", this);
    doc.defaultView?.removeEventListener("focus", this);
    doc.removeEventListener("scroll", this, true);
    this.destroyed = true;
    this.dom.remove();
  }

  // Focuses the first control, with a field's text selected. Returns false if
  // it can't take the focus.
  public focus(): boolean {
    if (!this.view.editable) {
      return false;
    }
    const wasFocused = this.popoverFocused;
    this.popoverFocused = true;
    this.render();
    const control = this.firstControl();
    if (control === null || !focusControlInput(this.view, control)) {
      this.popoverFocused = wasFocused;
      this.render();
      return false;
    }
    if (!wasFocused) {
      this.forget();
    }
    if ("select" in control) {
      control.select();
    }
    return true;
  }

  // The editor's focus and blur, the window's focus and resize, and scrolling
  // in the document
  public handleEvent(e: Event): void {
    switch (e.type) {
      case "blur":
        this.editorFocused = false;
        // Focus moving into the popover mustn't hide it on the way
        if (this.dom.contains((e as FocusEvent).relatedTarget as Node | null)) {
          this.popoverFocused = true;
        }
        this.render();
        break;
      case "focus":
        if (e.currentTarget === this.view.dom) {
          this.editorFocused = true;
          if (!this.popoverFocused) {
            this.forget();
          }
          this.render();
        } else if (
          // Back from another window, or from the page around an editor in an
          // iframe, a popover that no longer has the focus has lost it for
          // good
          this.popoverFocused &&
          !this.dom.contains(this.view.root.activeElement)
        ) {
          this.popoverFocused = false;
          this.forget();
          this.render();
        }
        break;
      case "resize":
        this.render();
        break;
      // Also while a target scrolled out of sight hides the popover
      case "scroll":
        if (this.dom.hidden === false || this.showsUnfocused()) {
          this.render();
        }
        break;
      default:
    }
  }

  public update(): void {
    this.render();
  }

  protected abstract anchor(state: EditorState): number;

  // Whether there's anything the popover can edit or add at the selection
  protected abstract applies(): boolean;

  // The block whose top edge the anchor is, if any, see positionPopover
  protected abstract block(): PopoverBlock | undefined;

  protected abstract clearTarget(): void;

  protected abstract findTarget(state: EditorState): void;

  // The control `focus` focuses, if any can take the focus
  protected abstract firstControl():
    HTMLButtonElement | HTMLInputElement | null;

  // Ends editing from the popover. Called while updating, so it may only
  // dispatch after the update, as from a microtask.
  protected abstract forget(): void;

  protected abstract handleShortcut(e: KeyboardEvent): boolean;

  // Whether the focused control would stop being able to take the focus with
  // the target at the selection
  protected abstract loses(active: Element | null): boolean;

  // Moves the focus off a control that loses it, before the controls are
  // rendered. Returns whether another control took it.
  protected moveFocusFrom(active: Element | null): boolean {
    const control = this.firstControl();
    return (
      control !== null &&
      control !== active &&
      focusControlInput(this.view, control)
    );
  }

  protected render(): void {
    if (this.destroyed) {
      return;
    }
    this.attach();
    const { state } = this.view;
    if (!this.view.editable || (!this.popoverFocused && !this.editorFocused)) {
      // A hidden field can't keep the focus, as when the editor is made
      // read-only while one has it
      const active = this.view.root.activeElement as HTMLElement | null;
      if (active !== null && this.dom.contains(active)) {
        active.blur();
      }
      this.clearTarget();
      this.targetState = null;
      this.dom.hidden = true;
      return;
    }
    const changed =
      this.targetState?.doc !== state.doc ||
      !this.targetState.selection.eq(state.selection);
    if (changed) {
      this.findTarget(state);
      this.targetState = state;
    }
    // Where nothing can be edited, as after an undo has moved the selection
    // into a code block, the popover gives the focus back. That's done after
    // the update, which this may be part of, so that other views don't see the
    // focus move in the middle of it.
    if (this.popoverFocused && !this.applies()) {
      queueMicrotask(() => {
        if (!this.destroyed && this.popoverFocused && !this.applies()) {
          this.forget();
          this.view.focus();
        }
      });
      return;
    }
    this.dom.hidden = !this.popoverFocused && !this.showsUnfocused();
    if (this.dom.hidden) {
      // The controls are rendered once it's shown again
      this.targetState = null;
      return;
    }
    // A control disabled with the focus, as by an undo, would drop it. The
    // focus moves to another control first, after the update as above, and
    // the controls change after.
    if (this.loses(this.view.root.activeElement)) {
      this.targetState = null;
      queueMicrotask(() => {
        const active = this.view.root.activeElement as HTMLElement | null;
        // Where no other control can take it, the focus is dropped, so that
        // this isn't repeated
        if (
          !this.destroyed &&
          this.loses(active) &&
          !this.moveFocusFrom(active)
        ) {
          active?.blur();
        }
        this.render();
      });
      return;
    }
    this.renderFields(changed);
    // A target scrolled out of sight takes its popover with it, unless the
    // popover has the focus, which hiding it would drop
    if (
      !positionPopover(
        this.view,
        this.dom,
        this.anchor(state),
        this.className,
        this.block(),
      ) &&
      !this.popoverFocused
    ) {
      this.dom.hidden = true;
    }
  }

  // With changed, the target at the selection may be another one, so the
  // controls that depend only on it are rendered too
  protected abstract renderFields(changed: boolean): void;

  protected returnFocus(): void {
    this.view.focus();
  }

  protected abstract showsUnfocused(): boolean;

  // The editor may be put in the page after it's created
  private attach(): void {
    const parent = this.view.dom.parentNode;
    if (!this.destroyed && parent !== null && this.dom.parentNode !== parent) {
      parent.insertBefore(this.dom, this.view.dom.nextSibling);
    }
  }

  private handlePopoverKeyDown(e: KeyboardEvent): void {
    if (isCompositionKey(e)) {
      return;
    }
    if (this.handleShortcut(e)) {
      e.preventDefault();
    } else if (
      // Undo and redo go to the editor's history, not the field's own
      isHistoryKey(e) &&
      this.view.someProp("handleKeyDown", (f) => f(this.view, e)) === true
    ) {
      e.preventDefault();
    } else if (e.key === "Escape" && !e.defaultPrevented) {
      // On the buttons, which the fields' own handling doesn't cover
      e.preventDefault();
      this.returnFocus();
    }
  }
}
