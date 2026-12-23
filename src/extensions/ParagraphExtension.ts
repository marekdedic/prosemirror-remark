import type { Paragraph, PhrasingContent } from "mdast";
import type {
  DOMOutputSpec,
  NodeSpec,
  Node as ProseMirrorNode,
  Schema,
} from "prosemirror-model";

import { createProseMirrorNode, NodeExtension } from "prosemirror-unified";

import { withoutTrailingBreaks } from "../utils/trailingBreaks";

export class ParagraphExtension extends NodeExtension<Paragraph> {
  public override proseMirrorNodeName(): string {
    return "paragraph";
  }

  public override proseMirrorNodeSpec(): NodeSpec {
    return {
      content: "inline*",
      group: "block",
      parseDOM: [{ tag: "p" }],
      toDOM: (): DOMOutputSpec => ["p", 0],
    };
  }

  public override proseMirrorNodeToUnistNodes(
    _node: ProseMirrorNode,
    convertedChildren: Array<PhrasingContent>,
  ): Array<Paragraph> {
    return [
      {
        children: withoutTrailingBreaks(convertedChildren),
        type: this.unistNodeName(),
      },
    ];
  }

  public override unistNodeName(): "paragraph" {
    return "paragraph";
  }

  public override unistNodeToProseMirrorNodes(
    _node: Paragraph,
    proseMirrorSchema: Schema<string, string>,
    convertedChildren: Array<ProseMirrorNode>,
  ): Array<ProseMirrorNode> {
    return createProseMirrorNode(
      this.proseMirrorNodeName(),
      proseMirrorSchema,
      convertedChildren,
    );
  }
}
