import type { Root, RootContent } from "mdast";
import type {
  NodeSpec,
  Node as ProseMirrorNode,
  Schema,
} from "prosemirror-model";

import { createProseMirrorNode, NodeExtension } from "prosemirror-unified";

import {
  isEmptyParagraph,
  withoutEmptyParagraphsBetweenLists,
} from "../utils/emptyParagraphs";

export class RootExtension extends NodeExtension<Root> {
  public override proseMirrorNodeName(): string {
    return "doc";
  }

  public override proseMirrorNodeSpec(): NodeSpec {
    return { content: "block+" };
  }

  public override proseMirrorNodeToUnistNodes(
    _node: ProseMirrorNode,
    convertedChildren: Array<RootContent>,
  ): Array<Root> {
    return [
      {
        children: withoutEmptyParagraphsBetweenLists(
          withoutEdgeParagraphs(convertedChildren),
        ),
        type: this.unistNodeName(),
      },
    ];
  }

  public override unistNodeName(): "root" {
    return "root";
  }

  public override unistNodeToProseMirrorNodes(
    _node: Root,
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

// Markdown can't write empty paragraphs, only blank lines, which are dropped at
// the document's start and end when it's parsed
function withoutEdgeParagraphs(
  children: Array<RootContent>,
): Array<RootContent> {
  let start = 0;
  let end = children.length;
  while (start < end && isEmptyParagraph(children[start])) {
    start++;
  }
  while (end > start && isEmptyParagraph(children[end - 1])) {
    end--;
  }
  return children.slice(start, end);
}
