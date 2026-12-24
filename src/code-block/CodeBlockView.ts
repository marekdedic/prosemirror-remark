import type { Node as ProseMirrorNode } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";

import { type Selection, TextSelection } from "prosemirror-state";

import type { Texts } from "../texts";

import {
  ControlField,
  type ControlFieldOptions,
  type FieldInput,
} from "../controls/ControlField";
import { ControlNodeView } from "../controls/ControlNodeView";
import { isBackwardKey, moveFromControl } from "../controls/nodeViewControl";
import { isRightToLeft } from "../utils/isRightToLeft";
import { isHistoryKey } from "../utils/keyboard";
import { lineEnding, lineEndingGlobal } from "../utils/lineEnding";
import { renderElement } from "../utils/renderElement";
import { setOrRemoveAttribute } from "../utils/setOrRemoveAttribute";
import {
  type CodeBlockAttrs,
  domAttrs,
  infoWhitespace,
  infoWhitespaceGlobal,
  nodeAttrs,
  normaliseLanguage,
  normaliseMeta,
  trimMetaStart,
} from "./codeBlockAttrs";
import {
  type CodeBlockFieldCaret,
  focusCodeBlockField,
} from "./focusCodeBlockField";

interface CodeBlockFieldOptions extends Omit<
  ControlFieldOptions,
  "attributes" | "autosize" | "commit" | "current"
> {
  attribute: keyof CodeBlockAttrs;
  normalise(value: string): string | null;
  placeholder: string;
}

export class CodeBlockView extends ControlNodeView {
  public readonly contentDOM: HTMLElement;
  public readonly dom: HTMLElement;
  protected readonly control: HTMLElement;
  private readonly language: ControlField;
  private readonly meta: ControlField;

  public constructor(
    node: ProseMirrorNode,
    view: EditorView,
    getPos: () => number | undefined,
    texts: Texts,
  ) {
    super(node, view, getPos);
    this.language = this.field({
      ariaLabel: texts.codeBlockLanguageAriaLabel,
      attribute: "lang",
      className: "prosemirror-remark-code-block-language",
      // Of typed text with whitespace (predictive text, autocomplete) or
      // pasted text only the first word is inserted
      filterInsertion: (data): string | null =>
        infoWhitespace.test(data) ? (normaliseLanguage(data) ?? "") : null,
      label: texts.codeBlockLanguage,
      normalise: normaliseLanguage,
      onBeforeInput: (e): boolean => this.handleLanguageInput(e),
      onKeyDown: (e): void => {
        this.handleKeyDown(e, this.language);
      },
      placeholder: texts.codeBlockLanguagePlaceholder,
      strip: (value): string => value.replace(infoWhitespaceGlobal, ""),
    });
    this.meta = this.field({
      ariaLabel: texts.codeBlockMetaAriaLabel,
      attribute: "meta",
      className: "prosemirror-remark-code-block-meta",
      filterInsertion: (data): string | null =>
        lineEnding.test(data) ? data.replace(lineEndingGlobal, " ") : null,
      label: texts.codeBlockMeta,
      normalise: normaliseMeta,
      onKeyDown: (e): void => {
        this.handleKeyDown(e, this.meta);
      },
      placeholder: texts.codeBlockMetaPlaceholder,
      strip: trimMetaStart,
    });

    this.control = renderElement(view, [
      "div",
      { class: "prosemirror-remark-code-block-info", contenteditable: "false" },
      this.language.dom,
      this.meta.dom,
    ]);
    this.contentDOM = renderElement(view, ["code"]);
    this.dom = renderElement(view, [
      "pre",
      { class: "prosemirror-remark-code-block" },
      this.control,
      this.contentDOM,
    ]);

    this.render();
  }

  public override stopEvent(event: Event): boolean {
    return (
      super.stopEvent(event) &&
      // Undo and redo go to the editor's history, not the field's own
      !(event.type === "keydown" && isHistoryKey(event as KeyboardEvent))
    );
  }

  protected render(): void {
    const dom = domAttrs(nodeAttrs(this.node));
    for (const [name, value] of Object.entries(dom.pre)) {
      setOrRemoveAttribute(this.dom, name, value);
    }
    for (const [name, value] of Object.entries(dom.code)) {
      setOrRemoveAttribute(this.contentDOM, name, value);
    }
    this.language.render();
    this.meta.render();
  }

  private field(options: CodeBlockFieldOptions): ControlField {
    const { attribute, placeholder } = options;
    return new ControlField(this.view, {
      ...options,
      attributes: { dir: "auto", placeholder, spellcheck: "false" },
      autosize: true,
      commit: (value): boolean => {
        const pos = this.getPos();
        if (pos === undefined) {
          return false;
        }
        const updated = options.normalise(value);
        if (updated !== nodeAttrs(this.node)[attribute]) {
          this.view.dispatch(
            this.view.state.tr.setNodeAttribute(pos, attribute, updated),
          );
        }
        return true;
      },
      // An input can't show line endings, so they're shown as spaces
      current: (): string =>
        (nodeAttrs(this.node)[attribute] ?? "").replace(lineEndingGlobal, " "),
    });
  }

  private handleKeyDown(e: KeyboardEvent, field: ControlField): void {
    const pos = this.getPos();
    if (pos === undefined) {
      return;
    }
    const { doc } = this.view.state;
    // Built only for the keys that move, not for every key typed in the field
    const toCode = (): Selection => TextSelection.create(doc, pos + 1);
    const above = (): Selection | null => this.above(pos);
    const { selectionEnd, selectionStart, value } = field.input;
    switch (e.key) {
      case "ArrowDown":
      case "Enter":
      case "Escape":
        moveFromControl(this.view, e, toCode());
        break;
      case "ArrowLeft":
      case "ArrowRight": {
        const atStart = selectionStart === 0 && selectionEnd === 0;
        const atEnd =
          selectionStart === value.length && selectionEnd === value.length;
        const left = e.key === "ArrowLeft";
        // Which edge of the field's text the key leaves at follows the field's
        // own direction (left-to-right for most language names), but where it
        // goes follows the tab's, as on the code side: in right-to-left text,
        // ArrowRight goes backward, towards the block above.
        const atEdge = left === isRightToLeft(field.input) ? atEnd : atStart;
        if (!atEdge) {
          return;
        }
        const backward = isBackwardKey(e.key, this.control);
        if (field === this.language) {
          if (backward) {
            moveFromControl(this.view, e, above());
          } else {
            this.moveToField(e, this.meta, e.key, toCode);
          }
        } else if (backward) {
          this.moveToField(e, this.language, e.key, above);
        } else {
          moveFromControl(this.view, e, toCode());
        }
        break;
      }
      case "ArrowUp":
        moveFromControl(this.view, e, above());
        break;
      case "Backspace":
        if (field === this.meta && selectionStart === 0 && selectionEnd === 0) {
          this.moveToField(e, this.language, "end", () => null);
        }
        break;
      default:
    }
  }

  // A typed space at the end of the language moves on to the meta, as in the
  // info string. Any other space does nothing, also without a language, where
  // a meta wouldn't be saved.
  private handleLanguageInput(e: FieldInput): boolean {
    const { selectionEnd, selectionStart, value } = this.language.input;
    if (
      e.inputType !== "insertText" ||
      e.data !== " " ||
      value === "" ||
      selectionStart !== value.length ||
      selectionEnd !== value.length
    ) {
      return false;
    }
    e.preventDefault();
    focusCodeBlockField(this.view, this.meta.input, "start");
    return true;
  }

  // A field the app hides can't take the focus, which then goes on past it
  private moveToField(
    e: KeyboardEvent,
    field: ControlField,
    caret: CodeBlockFieldCaret,
    past: () => Selection | null,
  ): void {
    if (focusCodeBlockField(this.view, field.input, caret)) {
      e.preventDefault();
    } else {
      moveFromControl(this.view, e, past());
    }
  }
}
