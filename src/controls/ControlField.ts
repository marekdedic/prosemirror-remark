import type { EditorView } from "prosemirror-view";

import { isCompositionKey } from "../utils/keyboard";
import { renderElement } from "../utils/renderElement";

export interface ControlFieldOptions {
  // The input's accessible name when there's no visible label
  ariaLabel: string;
  // Extra attributes for the input, such as placeholder or dir
  attributes: Record<string, string>;
  // Whether the input is sized to its value
  autosize: boolean;
  className: string;
  // Called with the field's value when it differs from current(). Returns
  // false if the edit can't be committed, so that the field is reset.
  commit(value: string): boolean;
  // The value the field shows for the document as it is
  current(): string;
  filterInsertion(data: string, inputType: string): string | null;
  label: string;
  onBeforeInput?(event: FieldInput): boolean;
  // Only called for keys without a modifier, outside of a composition
  onKeyDown(event: KeyboardEvent): void;
  // Whether the field's value already stands for current(), e.g. differing
  // only in what's normalised away, so that it isn't overwritten while typed
  shows?(value: string): boolean;
  strip(value: string): string;
}

// Text about to be inserted into a field, or another edit of it
export type FieldInput = Pick<
  InputEvent,
  "data" | "inputType" | "preventDefault"
>;

export class ControlField {
  public readonly dom: HTMLElement;
  public readonly input: HTMLInputElement;
  // While an IME composition is in progress, the field's text isn't committed
  // and mustn't be overwritten
  private composing = false;
  private readonly options: ControlFieldOptions;
  private readonly view: EditorView;

  public constructor(view: EditorView, options: ControlFieldOptions) {
    this.view = view;
    this.options = options;

    // Only a visible label is the name, so that the two can't differ
    this.input = renderElement(view, [
      "input",
      {
        type: "text",
        ...options.attributes,
        "aria-label": options.label === "" ? options.ariaLabel : null,
      },
    ]) as HTMLInputElement;
    this.input.addEventListener("beforeinput", (e) => {
      this.handleBeforeInput(e);
    });
    if (!("getTargetRanges" in InputEvent.prototype)) {
      this.replaceBeforeInput();
    }
    this.input.addEventListener("input", (e) => {
      this.resize();
      if (!e.isComposing) {
        this.commit();
      }
    });
    this.input.addEventListener("compositionstart", () => {
      this.composing = true;
    });
    this.input.addEventListener("compositionend", () => {
      this.composing = false;
      this.commit();
    });
    this.input.addEventListener("keydown", (e) => {
      if (isCompositionKey(e)) {
        return;
      }
      // Enter in a lone input would submit an enclosing form
      if (e.key === "Enter") {
        e.preventDefault();
      }
      // Shift-Enter does what Enter does, rather than nothing
      if (
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        (!e.shiftKey || e.key === "Enter")
      ) {
        options.onKeyDown(e);
      }
    });
    this.input.addEventListener("blur", () => {
      // Some input methods end a composition on blur without compositionend,
      // which would otherwise stop the field from syncing for good
      if (this.composing) {
        this.composing = false;
        this.commit();
      }
    });
    // Views aren't updated when only the editor's editable prop changes
    this.input.addEventListener("focus", () => {
      this.syncEditable();
    });

    this.dom = renderElement(view, [
      "label",
      { class: options.className },
      ...(options.label === ""
        ? []
        : [["span", { class: `${options.className}-label` }, options.label]]),
      this.input,
    ]);
  }

  public render(): void {
    const value = this.options.current();
    if (
      !this.composing &&
      this.input.value !== value &&
      this.options.shows?.(this.input.value) !== true
    ) {
      this.setValue(value);
    } else {
      this.resize();
    }
    this.syncEditable();
  }

  private commit(): void {
    const current = this.options.current();
    if (!this.view.editable) {
      this.setValue(current);
      return;
    }
    const { selectionStart, value } = this.input;
    const stripped = this.options.strip(value);
    if (stripped !== value) {
      this.setValue(
        stripped,
        this.options.strip(value.slice(0, selectionStart ?? value.length))
          .length,
      );
    }
    // A value the field shows differently from how it's stored (a meta with
    // line endings) is only replaced when it's edited
    if (stripped !== current && !this.options.commit(stripped)) {
      this.setValue(current);
    }
  }

  private handleBeforeInput(e: FieldInput): void {
    const { options } = this;
    if (
      !this.view.editable ||
      // Only the editor's history undoes changes to the field
      e.inputType === "historyUndo" ||
      e.inputType === "historyRedo"
    ) {
      e.preventDefault();
    } else if (
      options.onBeforeInput?.(e) !== true &&
      (e.inputType === "insertText" || e.inputType === "insertFromPaste") &&
      e.data !== null
    ) {
      const replacement = options.filterInsertion(e.data, e.inputType);
      if (replacement !== null) {
        e.preventDefault();
        this.insert(replacement);
      }
    }
  }

  private insert(text: string): void {
    if (text === "") {
      return;
    }
    this.input.setRangeText(
      text,
      this.input.selectionStart ?? this.input.value.length,
      this.input.selectionEnd ?? this.input.value.length,
      "end",
    );
    this.resize();
    this.commit();
  }

  // Firefox before 87 has no `beforeinput`. Text typed without key events, as
  // on-screen keyboards can, is only stripped after it's inserted there.
  private replaceBeforeInput(): void {
    const handle = (e: Event, inputType: string, data: string): void => {
      this.handleBeforeInput({
        data,
        inputType,
        preventDefault: () => {
          e.preventDefault();
        },
      });
    };
    // Unlike `keydown`, it's only sent for keys that insert text and after
    // `keydown` wasn't cancelled
    this.input.addEventListener("keypress", (e) => {
      // AltGr can be reported as Ctrl and Alt
      const shortcut = e.metaKey || (e.ctrlKey && !e.altKey);
      if (e.key.length === 1 && !shortcut) {
        handle(e, "insertText", e.key);
      }
    });
    this.input.addEventListener("paste", (e) => {
      const text = e.clipboardData?.getData("text/plain") ?? "";
      if (text !== "") {
        handle(e, "insertFromPaste", text);
      }
    });
  }

  private resize(): void {
    if (this.options.autosize) {
      // For the code block fields, only a fallback: the default stylesheet's
      // field-sizing overrides it where supported, so it matches what that
      // does, sizing to the placeholder only while it's shown. A size of 0
      // throws.
      this.input.size = Math.max(
        1,
        this.input.value.length || this.input.placeholder.length,
      );
    }
  }

  private setValue(value: string, caret?: number): void {
    this.input.value = value;
    if (caret !== undefined) {
      this.input.setSelectionRange(caret, caret);
    }
    this.resize();
  }

  private syncEditable(): void {
    this.input.readOnly = !this.view.editable;
  }
}
