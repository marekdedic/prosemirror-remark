import type { Html } from "mdast";
import type {
  DOMOutputSpec,
  NodeSpec,
  Node as ProseMirrorNode,
  Schema,
} from "prosemirror-model";
import type { Processor } from "unified";
import type { Node as UnistNode } from "unist";

import { createProseMirrorNode, NodeExtension } from "prosemirror-unified";

import { isBlockHTML, markBlockHTML } from "../utils/blockHTML";
import { breakBeforeHTML } from "../utils/breakBeforeHTML";

export class HTMLInlineExtension extends NodeExtension<Html> {
  public override proseMirrorNodeName(): string {
    return "html_inline";
  }

  public override proseMirrorNodeSpec(): NodeSpec {
    return {
      attrs: { value: {} },
      group: "inline table_inline",
      inline: true,
      leafText: (node: ProseMirrorNode): string =>
        node.attrs["value"] as string,
      parseDOM: [
        {
          // Anything else would be written out as Markdown
          getAttrs: (dom: Node | string): false | { value: string } => {
            const value = (dom as HTMLElement).textContent;
            return value.startsWith("<") && { value };
          },
          // Above InlineCodeExtension's `code`
          priority: 60,
          tag: "code.prosemirror-remark-html-inline",
        },
      ],
      toDOM: (node: ProseMirrorNode): DOMOutputSpec => [
        "code",
        { class: "prosemirror-remark-html-inline" },
        node.attrs["value"] as string,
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
    return processor.use(markBlockHTML).use(breakBeforeHTML);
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
    return node.type === this.unistNodeName() && !isBlockHTML(node);
  }
}
