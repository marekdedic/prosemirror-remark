import type { InputRule } from "prosemirror-inputrules";
import type { Schema } from "prosemirror-model";
import type { Plugin } from "prosemirror-state";

import {
  gfmAutolinkLiteralFromMarkdown,
  gfmAutolinkLiteralToMarkdown,
} from "mdast-util-gfm-autolink-literal";
import { gfmAutolinkLiteral } from "micromark-extension-gfm-autolink-literal";
import { Extension } from "prosemirror-unified";

import type { UnifiedProcessor } from "../utils/UnifiedProcessor";

import { buildUnifiedExtension } from "../utils/buildUnifiedExtension";
import { autolinkLiteralsPlugin } from "./autolinkLiterals";
import { autolinkLiteralInputRule } from "./linkInputRule";
import { linkMarkType } from "./linkRange";

export class ExtendedAutolinkExtension extends Extension {
  public override proseMirrorInputRules(
    proseMirrorSchema: Schema<string, string>,
  ): Array<InputRule> {
    const markType = linkMarkType(proseMirrorSchema);
    return markType === undefined ? [] : [autolinkLiteralInputRule(markType)];
  }

  public override proseMirrorPlugins(): Array<Plugin> {
    return [autolinkLiteralsPlugin()];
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
