import type { Node as ProseMirrorNode } from "prosemirror-model";
import type {
  EditorView,
  NodeView,
  ViewMutationRecord,
} from "prosemirror-view";

import { Selection, TextSelection } from "prosemirror-state";

import { isBackwardKey, moveFromControl } from "../controls/nodeViewControl";
import { uniqueId } from "../utils/uniqueId";

export class TaskListItemView implements NodeView {
  public readonly contentDOM: HTMLElement;
  public readonly dom: HTMLElement;
  private readonly checkbox: HTMLInputElement;
  private readonly checkboxContainer: HTMLElement;
  private readonly editableObserver: MutationObserver;
  private readonly getPos: () => number | undefined;
  private node: ProseMirrorNode;
  private readonly view: EditorView;

  public constructor(
    node: ProseMirrorNode,
    view: EditorView,
    getPos: () => number | undefined,
  ) {
    this.node = node;
    this.view = view;
    this.getPos = getPos;
    // The editor may be in another window, e.g. an iframe
    const doc = view.dom.ownerDocument;
    // The checkbox takes its accessible name from the item's content
    const id = contentId();
    const checkbox = doc.createElement("input");
    this.checkbox = checkbox;
    checkbox.setAttribute("type", "checkbox");
    checkbox.setAttribute("aria-labelledby", id);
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

    this.checkboxContainer = doc.createElement("span");
    this.checkboxContainer.setAttribute("contenteditable", "false");
    this.checkboxContainer.setAttribute(
      "class",
      "prosemirror-remark-task-list-item-checkbox",
    );
    this.checkboxContainer.appendChild(checkbox);

    this.contentDOM = doc.createElement("div");
    this.contentDOM.setAttribute(
      "class",
      "prosemirror-remark-task-list-item-content",
    );
    this.contentDOM.setAttribute("id", id);

    this.dom = doc.createElement("li");
    this.dom.setAttribute("class", "prosemirror-remark-task-list-item");
    this.dom.appendChild(this.checkboxContainer);
    this.dom.appendChild(this.contentDOM);

    // The node view isn't updated when only the editor's editable prop
    // changes, and a disabled checkbox gets no events of its own to catch up
    // on. ProseMirror mirrors the prop in the editor's contenteditable
    // attribute, so the checkbox follows that
    const Observer = doc.defaultView?.MutationObserver ?? MutationObserver;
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

  // Changes to the checkbox, such as disabling it in a read-only editor, aren't
  // content for ProseMirror to read back
  public ignoreMutation(mutation: ViewMutationRecord): boolean {
    return this.checkboxContainer.contains(mutation.target);
  }

  // No instanceof checks: in an iframe, events and nodes come from another
  // window than the global classes
  public stopEvent(event: Event): boolean {
    return this.checkboxContainer.contains(event.target as Node | null);
  }

  // Updated in place rather than redrawn, so the checkbox keeps the focus
  // when it's toggled from the keyboard
  public update(node: ProseMirrorNode): boolean {
    if (node.type !== this.node.type) {
      return false;
    }
    this.node = node;
    this.render();
    return true;
  }

  private handleArrowKey(e: KeyboardEvent): void {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) {
      return;
    }
    const pos = this.getPos();
    if (pos === undefined) {
      return;
    }
    const { doc } = this.view.state;
    // Built only for the keys that move, not for every key on the checkbox
    const toText = (): Selection => TextSelection.create(doc, pos + 2);
    // With nothing above, the checkbox keeps the focus
    const above = (): Selection | null =>
      Selection.findFrom(doc.resolve(pos), -1);
    switch (e.key) {
      case "ArrowDown":
        moveFromControl(this.view, e, toText());
        break;
      case "ArrowLeft":
      case "ArrowRight":
        moveFromControl(
          this.view,
          e,
          isBackwardKey(e.key, this.checkboxContainer) ? above() : toText(),
        );
        break;
      case "ArrowUp":
        moveFromControl(this.view, e, above());
        break;
      default:
        break;
    }
  }

  private render(): void {
    const checked = this.node.attrs["checked"] as boolean;
    this.checkbox.checked = checked;
    if (checked) {
      this.checkbox.setAttribute("checked", "checked");
    } else {
      this.checkbox.removeAttribute("checked");
    }
    this.dom.setAttribute("data-checked", String(checked));
  }
}

export function contentId(): string {
  return uniqueId("prosemirror-remark-task-list-item-content");
}
