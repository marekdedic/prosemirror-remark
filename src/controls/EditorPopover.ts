import type { EditorState, PluginView } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

import type { ControlField } from "./ControlField";

import { isCompositionKey, isHistoryKey } from "../utils/keyboard";
import { focusControlInput } from "./nodeViewControl";
import {
  type MeasuredPopover,
  measurePopover,
  type PopoverBlock,
} from "./popoverPosition";
import { PopoverStack } from "./PopoverStack";

// A popover for editing what's at the selection, drawn by a plugin view right
// after the editor. It shows while the editor or any of its popovers has the
// focus and there's something to edit, and follows the selection.
export abstract class EditorPopover<Target = unknown> implements PluginView {
  public readonly className: string;
  public readonly dom: HTMLElement;
  // The popover's name, shown while it's stacked with others
  public readonly heading: HTMLElement;
  public popoverFocused = false;
  protected destroyed = false;
  // The text fields, in the order the arrow keys move along
  protected fields: ReadonlyArray<ControlField> = [];
  // What's at the selection, as of the last render. Only kept up to date while
  // the editor or the popover has the focus.
  protected target: Target;
  protected readonly view: EditorView;
  private readonly find: (state: EditorState | null) => Target;
  private readonly stack: PopoverStack;
  // The state the target was found in, to find it only when the document or
  // the selection changes
  private targetState: EditorState | null = null;

  // `find` gets null for no target
  protected constructor(
    view: EditorView,
    className: string,
    label: string,
    find: (state: EditorState | null) => Target,
  ) {
    this.view = view;
    this.find = find;
    this.target = find(null);
    this.className = className;
    // The editor may be in another window, e.g. an iframe
    const doc = view.dom.ownerDocument;

    this.dom = doc.createElement("div");
    this.dom.setAttribute("class", className);
    this.dom.setAttribute("role", "group");
    this.dom.setAttribute("aria-label", label);
    this.dom.hidden = true;
    this.heading = doc.createElement("span");
    this.heading.setAttribute("class", `${className}-heading`);
    // The group's label already names it
    this.heading.setAttribute("aria-hidden", "true");
    this.heading.textContent = label;
    this.heading.hidden = true;
    this.dom.appendChild(this.heading);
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
      this.stack.render();
    });
    this.dom.addEventListener("focusout", (e) => {
      // Switching to another window changes nothing, as the browser gives
      // the focus back to the field
      if (
        !this.dom.contains(e.relatedTarget as Node | null) &&
        doc.hasFocus()
      ) {
        this.endEditing();
        this.stack.focusMovesTo(e.relatedTarget as Node | null);
        this.stack.render();
      }
    });

    this.stack = PopoverStack.forView(view);
    this.stack.add(this);
  }

  public destroy(): void {
    this.destroyed = true;
    this.dom.remove();
    this.stack.remove(this);
    this.stack.place();
  }

  // Once the popover doesn't have the focus
  public endEditing(): void {
    this.popoverFocused = false;
    this.forget?.();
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
      this.forget?.();
    }
    if ("select" in control) {
      control.select();
    }
    return true;
  }

  public followsScroll(): boolean {
    return this.dom.hidden === false || this.showsUnfocused();
  }

  // Whether the target is the one at the current selection
  public isCurrent(): boolean {
    const { state } = this.view;
    return (
      this.targetState?.doc === state.doc &&
      this.targetState.selection.eq(state.selection)
    );
  }

  public measure(): MeasuredPopover {
    return measurePopover(
      this.view,
      this.dom,
      this.anchor(this.view.state),
      this.className,
      this.block?.(),
    );
  }

  public render(): void {
    const wasHidden = this.dom.hidden;
    this.renderControls();
    if (wasHidden === false || this.dom.hidden === false) {
      this.stack.place();
    }
  }

  public update(): void {
    this.render();
  }

  protected abstract anchor(state: EditorState): number;

  // Whether there's anything the popover can edit or add at the selection
  protected abstract applies(): boolean;

  // The block whose top edge the anchor is, if any, see measurePopover
  protected block?(): PopoverBlock | undefined;

  // The control `focus` focuses, if any can take the focus
  protected abstract firstControl():
    HTMLButtonElement | HTMLInputElement | null;

  // Ends editing from the popover. Called while updating, so it may only
  // dispatch after the update, as from a microtask.
  protected forget?(): void;

  // For the fields' onKeyDown
  protected readonly handleFieldKeyDown = (e: KeyboardEvent): void => {
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp": {
        const index = this.fields.findIndex(
          ({ input }) => input === e.currentTarget,
        );
        const next = this.fields[index + (e.key === "ArrowDown" ? 1 : -1)] as
          ControlField | undefined;
        if (next !== undefined && !next.input.disabled) {
          e.preventDefault();
          next.input.focus();
        }
        break;
      }
      case "Enter":
      case "Escape":
        e.preventDefault();
        this.returnFocus();
        break;
      default:
    }
  };

  protected handleShortcut?(e: KeyboardEvent): boolean;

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

  // With changed, the target at the selection may be another one, so the
  // controls that depend only on it are rendered too
  protected abstract renderFields(changed: boolean): void;

  protected returnFocus(): void {
    this.view.focus();
  }

  protected abstract showsUnfocused(): boolean;

  private handlePopoverKeyDown(e: KeyboardEvent): void {
    if (isCompositionKey(e)) {
      return;
    }
    if (this.handleShortcut?.(e) === true) {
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

  private renderControls(): void {
    if (this.destroyed) {
      return;
    }
    this.stack.attach();
    const { state } = this.view;
    if (!this.view.editable || !this.stack.hasFocus()) {
      // A hidden field can't keep the focus, as when the editor is made
      // read-only while one has it
      const active = this.view.root.activeElement as HTMLElement | null;
      if (active !== null && this.dom.contains(active)) {
        active.blur();
      }
      this.target = this.find(null);
      this.targetState = null;
      this.dom.hidden = true;
      return;
    }
    const changed = !this.isCurrent();
    if (changed) {
      this.target = this.find(state);
      this.targetState = state;
    }
    // Where nothing can be edited, as after an undo has moved the selection
    // into a code block, the popover gives the focus back. That's done after
    // the update, which this may be part of, so that other views don't see the
    // focus move in the middle of it.
    if (this.popoverFocused && !this.applies()) {
      queueMicrotask(() => {
        if (!this.destroyed && this.popoverFocused && !this.applies()) {
          this.forget?.();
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
  }
}
