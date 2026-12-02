import type { Node as ProseMirrorNode } from "prosemirror-model";
import type { EditorView, NodeView } from "prosemirror-view";

import { deferredSrc } from "../utils/imageEditorState";
import { setOrRemoveAttribute } from "../utils/setOrRemoveAttribute";

// The view of each image's DOM, for the popover to load a deferred src
const imageViews = new WeakMap<Node, ImageView>();

export class ImageView implements NodeView {
  public readonly dom: HTMLImageElement;
  private node: ProseMirrorNode;
  // Whether the view shows the deferred image, rather than another image it
  // showed before ProseMirror updated it with the deferred one
  private showsDeferred = false;
  private readonly view: EditorView;

  public constructor(node: ProseMirrorNode, view: EditorView) {
    this.node = node;
    this.view = view;
    // The editor may be in another window, e.g. an iframe
    this.dom = view.dom.ownerDocument.createElement("img");
    imageViews.set(this.dom, this);
    this.render();
  }

  public static forDOM(dom: Node | null): ImageView | undefined {
    return dom === null ? undefined : imageViews.get(dom);
  }

  // While the image popover defers it, the src the image was last loaded with
  // stays, so that a URL isn't fetched at each keystroke. The view's state is
  // already the new one while the view is updated.
  public render(): void {
    const attrs = this.node.attrs as Record<string, string | null>;
    setOrRemoveAttribute(this.dom, "alt", attrs["alt"]);
    setOrRemoveAttribute(this.dom, "title", attrs["title"]);
    const deferred = deferredSrc(this.view.state, this.node);
    if (deferred === undefined) {
      setOrRemoveAttribute(this.dom, "src", attrs["src"]);
      this.showsDeferred = false;
    } else if (!this.showsDeferred) {
      // A view built for the deferred image, or one ProseMirror moves to it
      // from another image, shows what the image showed before
      setOrRemoveAttribute(this.dom, "src", deferred);
      this.showsDeferred = true;
    }
  }

  public update(node: ProseMirrorNode): boolean {
    if (node.type !== this.node.type) {
      return false;
    }
    this.node = node;
    this.render();
    return true;
  }
}
