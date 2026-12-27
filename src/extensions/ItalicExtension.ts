import type { Emphasis, PhrasingContent } from "mdast";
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

export class ItalicExtension extends MarkExtension<Emphasis> {
  public override processConvertedUnistNodes(
    convertedNodes: Array<PhrasingContent>,
  ): Emphasis {
    return { children: convertedNodes, type: this.unistNodeName() };
  }

  public override proseMirrorInputRules(
    proseMirrorSchema: Schema<string, string>,
  ): Array<InputRule> {
    return [
      escapableMarkInputRule(
        /(?<opening>(?<!\*)\*)(?<content>[^\s*](?:.*\S)?)(?<closing>\*)(?<trailing>[^*])$/u,
        proseMirrorSchema.marks[this.proseMirrorMarkName()],
      ),
      // CommonMark allows `_` emphasis only next to whitespace or punctuation
      escapableMarkInputRule(
        /(?<opening>(?<![^\s\p{P}\p{S}]|_)_)(?<content>[^\s_](?:.*\S)?)(?<closing>_)(?<trailing>(?!_)[\s\p{P}\p{S}])$/u,
        proseMirrorSchema.marks[this.proseMirrorMarkName()],
      ),
    ];
  }

  public override proseMirrorKeymap(
    proseMirrorSchema: Schema<string, string>,
  ): Record<string, Command> {
    const markType = proseMirrorSchema.marks[this.proseMirrorMarkName()];
    return {
      "Mod-i": toggleMark(markType),
      "Mod-I": toggleMark(markType),
    };
  }

  public override proseMirrorMarkName(): string {
    return "em";
  }

  public override proseMirrorMarkSpec(): MarkSpec {
    return {
      parseDOM: [
        // ProseMirror applies `clearMark` before the mark of the tag itself
        {
          getAttrs: (dom) => dom.style.fontStyle !== "normal" && null,
          tag: "i, em",
        },
        {
          clearMark: (mark) => mark.type.name === this.proseMirrorMarkName(),
          style: "font-style=normal",
        },
        {
          getAttrs: (value) => value === "italic" && null,
          style: "font-style",
        },
      ],
      toDOM: (): DOMOutputSpec => ["em", 0],
    };
  }

  public override unistNodeName(): "emphasis" {
    return "emphasis";
  }

  public override unistNodeToProseMirrorNodes(
    _node: Emphasis,
    proseMirrorSchema: Schema<string, string>,
    convertedChildren: Array<ProseMirrorNode>,
  ): Array<ProseMirrorNode> {
    return addMarkToNodes(
      convertedChildren,
      proseMirrorSchema.marks[this.proseMirrorMarkName()].create(),
    );
  }
}
