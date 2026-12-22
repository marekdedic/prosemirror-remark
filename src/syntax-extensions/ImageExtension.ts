import type { Image } from "mdast";
import type {
  DOMOutputSpec,
  NodeSpec,
  Node as ProseMirrorNode,
  Schema,
} from "prosemirror-model";
import type {
  Command,
  EditorState,
  Plugin,
  Transaction,
} from "prosemirror-state";
import type { EditorView, NodeViewConstructor } from "prosemirror-view";

import {
  createProseMirrorNode,
  type Extension,
  NodeExtension,
} from "prosemirror-unified";

import { resolveTexts, type Texts } from "../texts";
import { imageAtSelection } from "../utils/imageAtSelection";
import { hasImageEditor } from "../utils/imageEditorState";
import { setImageTransaction } from "../utils/imageTransaction";
import { normaliseHref, normaliseTitle } from "../utils/linkTransaction";
import { imageEditorPlugin, ImageEditorView } from "./ImageEditorView";
import { ImageView } from "./ImageView";
import { ParagraphExtension } from "./ParagraphExtension";

export interface ImageExtensionOptions {
  /**
   * Whether to show the popover for editing the selected image or inserting
   * one. Defaults to `true`.
   */
  editor?: boolean;
  /**
   * The text of the image editor. Leaving out a key keeps its English default.
   */
  texts?: Partial<Texts>;
}

export class ImageExtension extends NodeExtension<Image> {
  private readonly editor: boolean;
  private readonly texts: Texts;

  public constructor(options: ImageExtensionOptions = {}) {
    super();
    this.editor = options.editor ?? true;
    this.texts = resolveTexts(options.texts);
  }

  public override dependencies(): Array<Extension> {
    return [new ParagraphExtension()];
  }

  public override proseMirrorKeymap(): Record<string, Command> {
    return this.editor ? { Enter: editSelectedImage } : {};
  }

  public override proseMirrorNodeName(): string {
    return "image";
  }

  public override proseMirrorNodeSpec(): NodeSpec {
    return {
      attrs: {
        alt: { default: null },
        src: {},
        title: { default: null },
      },
      draggable: true,
      group: "inline table_inline",
      inline: true,
      parseDOM: [
        {
          getAttrs: (
            dom: Node | string,
          ): {
            alt: string | null;
            src: string | null;
            title: string | null;
          } => ({
            alt: (dom as HTMLElement).getAttribute("alt"),
            src: (dom as HTMLElement).getAttribute("src"),
            title: (dom as HTMLElement).getAttribute("title"),
          }),
          tag: "img[src]",
        },
      ],
      toDOM: (node: ProseMirrorNode): DOMOutputSpec => ["img", node.attrs],
    };
  }

  public override proseMirrorNodeToUnistNodes(
    node: ProseMirrorNode,
  ): Array<Image> {
    return [
      {
        type: this.unistNodeName(),
        url: node.attrs["src"] as string,
        ...(node.attrs["alt"] !== null && { alt: node.attrs["alt"] as string }),
        ...(node.attrs["title"] !== null && {
          title: node.attrs["title"] as string,
        }),
      },
    ];
  }

  public override proseMirrorNodeView(): NodeViewConstructor | null {
    return (node, view) => new ImageView(node, view);
  }

  public override proseMirrorPlugins(): Array<Plugin> {
    return this.editor ? [imageEditorPlugin(this.texts)] : [];
  }

  public override unistNodeName(): "image" {
    return "image";
  }

  public override unistNodeToProseMirrorNodes(
    node: Image,
    proseMirrorSchema: Schema<string, string>,
    convertedChildren: Array<ProseMirrorNode>,
  ): Array<ProseMirrorNode> {
    return createProseMirrorNode(
      this.proseMirrorNodeName(),
      proseMirrorSchema,
      convertedChildren,
      {
        alt: node.alt,
        src: node.url,
        title: node.title,
      },
    );
  }
}

/**
 * Focuses the image popover's URL field, to edit the selected image or insert
 * one at an empty selection. Doesn't apply where no image can be set, when the
 * popover is turned off or the editor isn't editable. Without a view, only
 * whether an image can be set is checked, as menus do.
 */
export function openImageEditor(): Command {
  return (state, dispatch, view): boolean => {
    if (!imageAtSelection(state).applies) {
      return false;
    }
    if (view === undefined) {
      return dispatch === undefined && hasImageEditor(state);
    }
    const editor = ImageEditorView.forView(view);
    if (!view.editable || editor === undefined) {
      return false;
    }
    return dispatch === undefined || editor.focus();
  };
}

/**
 * Sets the URL, alt text and title of the selected image, keeping those left
 * out. At an empty selection, inserts an image and selects it, unless the URL
 * is empty.
 */
export function setImage(attrs: {
  alt?: string | null;
  src: string;
  title?: string | null;
}): Command {
  return (state, dispatch): boolean => {
    const tr = setImageTransaction(state, {
      src: normaliseHref(attrs.src),
      ...(attrs.alt !== undefined && { alt: normaliseTitle(attrs.alt) }),
      ...(attrs.title !== undefined && { title: normaliseTitle(attrs.title) }),
    });
    if (tr === null) {
      return false;
    }
    if (tr.docChanged) {
      dispatch?.(tr);
    }
    return true;
  };
}

// Applies even when the popover can't take the focus, as splitBlock would
// delete the image
function editSelectedImage(
  state: EditorState,
  dispatch?: (tr: Transaction) => void,
  view?: EditorView,
): boolean {
  if (imageAtSelection(state).image === null || view?.editable === false) {
    return false;
  }
  if (dispatch !== undefined && view !== undefined) {
    ImageEditorView.forView(view)?.focus();
  }
  return true;
}
