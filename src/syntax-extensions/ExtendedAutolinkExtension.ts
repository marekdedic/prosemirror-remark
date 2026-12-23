import type { InputRule } from "prosemirror-inputrules";
import type { Schema } from "prosemirror-model";

import {
  gfmAutolinkLiteralFromMarkdown,
  gfmAutolinkLiteralToMarkdown,
} from "mdast-util-gfm-autolink-literal";
import { gfmAutolinkLiteral } from "micromark-extension-gfm-autolink-literal";
import { Extension } from "prosemirror-unified";

import type { UnifiedProcessor } from "../utils/UnifiedProcessor";

import { buildUnifiedExtension } from "../utils/buildUnifiedExtension";
import { autolinkLiteralInputRule } from "../utils/linkInputRule";
import { linkMarkType } from "../utils/linkRange";

export class ExtendedAutolinkExtension extends Extension {
  public override proseMirrorInputRules(
    proseMirrorSchema: Schema<string, string>,
  ): Array<InputRule> {
    const markType = linkMarkType(proseMirrorSchema);
    return markType === undefined ? [] : [autolinkLiteralInputRule(markType)];
  }

  public override unifiedInitializationHook(
    processor: UnifiedProcessor,
  ): UnifiedProcessor {
    return processor.use(
      buildUnifiedExtension(
        [gfmAutolinkLiteral()],
        [gfmAutolinkLiteralFromMarkdown()],
        [gfmAutolinkLiteralToMarkdown()],
      ),
    );
  }
}
