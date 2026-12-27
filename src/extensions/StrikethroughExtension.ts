import type { Delete, PhrasingContent } from "mdast";
import type { InputRule } from "prosemirror-inputrules";
import type {
  DOMOutputSpec,
  MarkSpec,
  Node as ProseMirrorNode,
  Schema,
} from "prosemirror-model";

import {
  gfmStrikethroughFromMarkdown,
  gfmStrikethroughToMarkdown,
} from "mdast-util-gfm-strikethrough";
import { gfmStrikethrough } from "micromark-extension-gfm-strikethrough";
import { MarkExtension } from "prosemirror-unified";

import type { UnifiedProcessor } from "../utils/UnifiedProcessor";

import { addMarkToNodes } from "../utils/addMarkToNodes";
import { buildUnifiedExtension } from "../utils/buildUnifiedExtension";
import { escapableMarkInputRule } from "../utils/escapableMarkInputRule";

export class StrikethroughExtension extends MarkExtension<Delete> {
  public override processConvertedUnistNodes(
    convertedNodes: Array<PhrasingContent>,
  ): Delete {
    return { children: convertedNodes, type: this.unistNodeName() };
  }

  public override proseMirrorInputRules(
    proseMirrorSchema: Schema<string, string>,
  ): Array<InputRule> {
    return [
      escapableMarkInputRule(
        /(?<opening>(?<!~)~)(?<content>[^\s~](?:.*[^\s~])?)(?<closing>~)(?<trailing>[^~])$/u,
        proseMirrorSchema.marks[this.proseMirrorMarkName()],
      ),
      escapableMarkInputRule(
        /(?<opening>(?<!~)~~)(?<content>[^\s~](?:.*[^\s~])?)(?<closing>~~)(?<trailing>[^~])$/u,
        proseMirrorSchema.marks[this.proseMirrorMarkName()],
      ),
    ];
  }

  public override proseMirrorMarkName(): string {
    return "strikethrough";
  }

  public override proseMirrorMarkSpec(): MarkSpec {
    return {
      parseDOM: [
        { tag: "s" },
        { tag: "del" },
        {
          getAttrs: (value) =>
            /(?:^|\s)line-through(?:\s|$)/u.test(value) && null,
          style: "text-decoration",
        },
      ],
      toDOM: (): DOMOutputSpec => ["s", 0],
    };
  }

  public override unifiedInitializationHook(
    processor: UnifiedProcessor,
  ): UnifiedProcessor {
    return processor.use(
      buildUnifiedExtension(
        [gfmStrikethrough()],
        [gfmStrikethroughFromMarkdown()],
        [gfmStrikethroughToMarkdown()],
      ),
    );
  }

  public override unistNodeName(): "delete" {
    return "delete";
  }

  public override unistNodeToProseMirrorNodes(
    _node: Delete,
    proseMirrorSchema: Schema<string, string>,
    convertedChildren: Array<ProseMirrorNode>,
  ): Array<ProseMirrorNode> {
    return addMarkToNodes(
      convertedChildren,
      proseMirrorSchema.marks[this.proseMirrorMarkName()].create(),
    );
  }
}
