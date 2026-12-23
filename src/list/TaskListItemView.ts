import type { Node as ProseMirrorNode } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";

import { TextSelection } from "prosemirror-state";

import { ControlNodeView } from "../controls/ControlNodeView";
import { isBackwardKey, moveFromControl } from "../controls/nodeViewControl";
import { renderElement } from "../utils/renderElement";
import { uniqueId } from "../utils/uniqueId";

export class TaskListItemView extends ControlNodeView {
  public readonly contentDOM: HTMLElement;
  public readonly dom: HTMLElement;
  protected readonly control: HTMLElement;
  private readonly checkbox: HTMLInputElement;
  private readonly editableObserver: MutationObserver;

  public constructor(
    node: ProseMirrorNode,
    view: EditorView,
    getPos: () => number | undefined,
  ) {
    super(node, view, getPos);
    // The checkbox takes its accessible name from the item's content
    const id = contentId();
    const checkbox = renderElement(view, [
      "input",
      { "aria-labelledby": id, type: "checkbox" },
    ]) as HTMLInputElement;
    this.checkbox = checkbox;
    checkbox.disabled = !view.editable;
    checkbox.addEventListener("click", (e) => {
      const pos = getPos();
      if (pos === undefined || !view.editable) {
        e.preventDefault();
        return;
      }
      view.dispatch(
        view.state.tr.setNodeAttribute(
          pos,
          "checked",
          !(this.node.attrs["checked"] as boolean),
        ),
      );
      // The browser toggles the checkbox itself, which must be undone when the
      // transaction is filtered out. Preventing that instead would make the
      // browser restore the checkbox after update() has set its new state.
      checkbox.checked = this.node.attrs["checked"] as boolean;
    });
    checkbox.addEventListener("keydown", (e) => {
      // Enter in a lone input would submit an enclosing form
      if (e.key === "Enter") {
        e.preventDefault();
      }
      this.handleArrowKey(e);
    });

    this.control = renderElement(view, [
      "span",
      {
        class: "prosemirror-remark-task-list-item-checkbox",
        contenteditable: "false",
      },
      checkbox,
    ]);
    this.contentDOM = renderElement(view, [
      "div",
      { class: "prosemirror-remark-task-list-item-content", id },
    ]);
    this.dom = renderElement(view, [
      "li",
      { class: "prosemirror-remark-task-list-item" },
      this.control,
      this.contentDOM,
    ]);

    // The node view isn't updated when only the editor's editable prop
    // changes, and a disabled checkbox gets no events of its own to catch up
    // on. ProseMirror mirrors the prop in the editor's contenteditable
    // attribute, so the checkbox follows that
    const Observer =
      view.dom.ownerDocument.defaultView?.MutationObserver ?? MutationObserver;
    this.editableObserver = new Observer(() => {
      checkbox.disabled = !view.editable;
    });
    this.editableObserver.observe(view.dom, {
      attributeFilter: ["contenteditable"],
    });

    this.render();
  }

  public destroy(): void {
    this.editableObserver.disconnect();
  }

  protected render(): void {
    const checked = this.node.attrs["checked"] as boolean;
    this.checkbox.checked = checked;
    if (checked) {
      this.checkbox.setAttribute("checked", "checked");
    } else {
      this.checkbox.removeAttribute("checked");
    }
    this.dom.setAttribute("data-checked", String(checked));
  }

  private handleArrowKey(e: KeyboardEvent): void {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) {
      return;
    }
    const pos = this.getPos();
    if (pos === undefined) {
      return;
    }
    // Built only for the keys that move, not for every key on the checkbox
    const toText = (): TextSelection =>
      TextSelection.create(this.view.state.doc, pos + 2);
    switch (e.key) {
      case "ArrowDown":
        moveFromControl(this.view, e, toText());
        break;
      case "ArrowLeft":
      case "ArrowRight":
        moveFromControl(
          this.view,
          e,
          isBackwardKey(e.key, this.control) ? this.above(pos) : toText(),
        );
        break;
      case "ArrowUp":
        moveFromControl(this.view, e, this.above(pos));
        break;
      default:
        break;
    }
  }
}

export function contentId(): string {
  return uniqueId("prosemirror-remark-task-list-item-content");
}
