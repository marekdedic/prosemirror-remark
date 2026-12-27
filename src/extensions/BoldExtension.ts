import type { PhrasingContent, Strong } from "mdast";
import type { InputRule } from "prosemirror-inputrules";
import type {
  DOMOutputSpec,
  MarkSpec,
  Node as ProseMirrorNode,
  Schema,
} from "prosemirror-model";
import type { Command } from "prosemirror-state";

import { toggleMark } from "prosemirror-commands";
import { MarkExtension } from "prosemirror-unified";

import { addMarkToNodes } from "../utils/addMarkToNodes";
import { escapableMarkInputRule } from "../utils/escapableMarkInputRule";

const normalWeight = /^(?:normal|lighter|[1-4]\d{2})$/u;

export class BoldExtension extends MarkExtension<Strong> {
  public override processConvertedUnistNodes(
    convertedNodes: Array<PhrasingContent>,
  ): Strong {
    return { children: convertedNodes, type: this.unistNodeName() };
  }

  public override proseMirrorInputRules(
    proseMirrorSchema: Schema<string, string>,
  ): Array<InputRule> {
    return [
      escapableMarkInputRule(
        /(?<opening>(?<!\*)\*\*)(?<content>\S(?:.*\S)?)(?<closing>\*\*)(?<trailing>[\s\S])$/u,
        proseMirrorSchema.marks[this.proseMirrorMarkName()],
      ),
      // CommonMark allows `_` emphasis only next to whitespace or punctuation
      escapableMarkInputRule(
        /(?<opening>(?<![^\s\p{P}\p{S}]|_)__)(?<content>\S(?:.*\S)?)(?<closing>__)(?<trailing>[\s\p{P}\p{S}])$/u,
        proseMirrorSchema.marks[this.proseMirrorMarkName()],
      ),
    ];
  }

  public override proseMirrorKeymap(
    proseMirrorSchema: Schema<string, string>,
  ): Record<string, Command> {
    const markType = proseMirrorSchema.marks[this.proseMirrorMarkName()];
    return {
      "Mod-b": toggleMark(markType),
      "Mod-B": toggleMark(markType),
    };
  }

  public override proseMirrorMarkName(): string {
    return "strong";
  }

  public override proseMirrorMarkSpec(): MarkSpec {
    return {
      parseDOM: [
        // ProseMirror applies `clearMark` before the mark of the tag itself.
        // Google Docs wraps everything it copies in a `b` with a normal weight.
        {
          getAttrs: (dom) => !normalWeight.test(dom.style.fontWeight) && null,
          tag: "b, strong",
        },
        {
          clearMark: (mark) => mark.type.name === this.proseMirrorMarkName(),
          getAttrs: (value) => normalWeight.test(value) && null,
          style: "font-weight",
        },
        {
          getAttrs: (value) =>
            /^(?:bold(?:er)?|[5-9]\d{2,})$/u.test(value) && null,
          style: "font-weight",
        },
      ],
      toDOM: (): DOMOutputSpec => ["strong", 0],
    };
  }

  public override unistNodeName(): "strong" {
    return "strong";
  }

  public override unistNodeToProseMirrorNodes(
    _node: Strong,
    proseMirrorSchema: Schema<string, string>,
    convertedChildren: Array<ProseMirrorNode>,
  ): Array<ProseMirrorNode> {
    return addMarkToNodes(
      convertedChildren,
      proseMirrorSchema.marks[this.proseMirrorMarkName()].create(),
    );
  }
}
