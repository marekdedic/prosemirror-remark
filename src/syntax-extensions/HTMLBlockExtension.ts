import type { Html } from "mdast";
import type {
  DOMOutputSpec,
  NodeSpec,
  Node as ProseMirrorNode,
  Schema,
} from "prosemirror-model";
import type { Processor } from "unified";
import type { Node as UnistNode } from "unist";

import {
  createProseMirrorNode,
  type Extension,
  NodeExtension,
} from "prosemirror-unified";

import { isBlockHTML, markBlockHTML } from "../utils/blockHTML";
import { ParagraphExtension } from "./ParagraphExtension";

export class HTMLBlockExtension extends NodeExtension<Html> {
  public override dependencies(): Array<Extension> {
    return [new ParagraphExtension()];
  }

  public override proseMirrorNodeName(): string {
    return "html_block";
  }

  public override proseMirrorNodeSpec(): NodeSpec {
    return {
      attrs: { value: {} },
      group: "block",
      leafText: (node: ProseMirrorNode): string =>
        node.attrs["value"] as string,
      parseDOM: [
        {
          // Anything else would be written out as Markdown
          getAttrs: (dom: Node | string): false | { value: string } => {
            const text = (dom as HTMLElement).textContent;
            // Indented by 4 or more columns (any tab reaches column 4), it
            // would be indented code
            const value = /^ {0,3}</u.test(text)
              ? text
              : text.replace(/^[\t ]+/u, "");
            return /^ {0,3}</u.test(value) && { value };
          },
          // Above CodeBlockExtension's `pre`
          priority: 60,
          tag: "pre.prosemirror-remark-html-block",
        },
      ],
      toDOM: (node: ProseMirrorNode): DOMOutputSpec => [
        "pre",
        { class: "prosemirror-remark-html-block" },
        ["code", node.attrs["value"] as string],
      ],
    };
  }

  public override proseMirrorNodeToUnistNodes(
    node: ProseMirrorNode,
  ): Array<Html> {
    return [
      { type: this.unistNodeName(), value: node.attrs["value"] as string },
    ];
  }

  public override unifiedInitializationHook(
    processor: Processor<UnistNode, UnistNode, UnistNode, UnistNode, string>,
  ): Processor<UnistNode, UnistNode, UnistNode, UnistNode, string> {
    return processor.use(markBlockHTML);
  }

  public override unistNodeName(): "html" {
    return "html";
  }

  public override unistNodeToProseMirrorNodes(
    node: Html,
    proseMirrorSchema: Schema<string, string>,
  ): Array<ProseMirrorNode> {
    return createProseMirrorNode(
      this.proseMirrorNodeName(),
      proseMirrorSchema,
      [],
      { value: node.value },
    );
  }

  public override unistToProseMirrorTest(node: UnistNode): boolean {
    return node.type === this.unistNodeName() && isBlockHTML(node);
  }
}
