import type { Node as ProseMirrorNode } from "prosemirror-model";
import type {
  EditorView,
  NodeView,
  ViewMutationRecord,
} from "prosemirror-view";

import { Selection } from "prosemirror-state";

// A node view with a control before its content
export abstract class ControlNodeView implements NodeView {
  public abstract readonly contentDOM: HTMLElement;
  public abstract readonly dom: HTMLElement;
  protected abstract readonly control: HTMLElement;
  protected readonly getPos: () => number | undefined;
  protected node: ProseMirrorNode;
  protected readonly view: EditorView;

  protected constructor(
    node: ProseMirrorNode,
    view: EditorView,
    getPos: () => number | undefined,
  ) {
    this.node = node;
    this.view = view;
    this.getPos = getPos;
  }

  // Changes to the control aren't content for ProseMirror to read back
  public ignoreMutation(mutation: ViewMutationRecord): boolean {
    return this.control.contains(mutation.target);
  }

  // No instanceof checks: in an iframe, events and nodes come from another
  // window than the global classes
  public stopEvent(event: Event): boolean {
    return this.control.contains(event.target as Node | null);
  }

  // Updated in place rather than redrawn, so that the control keeps the focus
  public update(node: ProseMirrorNode): boolean {
    if (node.type !== this.node.type) {
      return false;
    }
    this.node = node;
    this.render();
    return true;
  }

  // With nothing above, the control keeps the focus
  protected above(pos: number): Selection | null {
    return Selection.findFrom(this.view.state.doc.resolve(pos), -1);
  }

  protected abstract render(): void;
}
