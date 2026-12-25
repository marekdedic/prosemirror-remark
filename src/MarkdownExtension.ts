import { Extension } from "prosemirror-unified";
import remarkParse from "remark-parse";
import remarkStringify from "remark-stringify";

import type { Texts } from "./texts";
import type { UnifiedProcessor } from "./utils/UnifiedProcessor";

import { CodeBlockExtension } from "./code-block/CodeBlockExtension";
import { BlockquoteExtension } from "./extensions/BlockquoteExtension";
import { BoldExtension } from "./extensions/BoldExtension";
import { BreakExtension } from "./extensions/BreakExtension";
import { DefinitionExtension } from "./extensions/DefinitionExtension";
import { HeadingExtension } from "./extensions/HeadingExtension";
import { HorizontalRuleExtension } from "./extensions/HorizontalRuleExtension";
import { InlineCodeExtension } from "./extensions/InlineCodeExtension";
import { ItalicExtension } from "./extensions/ItalicExtension";
import { ParagraphExtension } from "./extensions/ParagraphExtension";
import { RootExtension } from "./extensions/RootExtension";
import { TextExtension } from "./extensions/TextExtension";
import {
  ImageExtension,
  type ImageExtensionOptions,
} from "./image/ImageExtension";
import { ImageReferenceExtension } from "./image/ImageReferenceExtension";
import { LinkExtension, type LinkExtensionOptions } from "./link/LinkExtension";
import { LinkReferenceExtension } from "./link/LinkReferenceExtension";
import { ListItemExtension } from "./list/ListItemExtension";
import { OrderedListExtension } from "./list/OrderedListExtension";
import { UnorderedListExtension } from "./list/UnorderedListExtension";

export interface MarkdownExtensionOptions {
  image?: Omit<ImageExtensionOptions, "texts">;
  link?: Omit<LinkExtensionOptions, "texts">;
  /**
   * The text of the editor's controls, for every extension the bundle
   * includes. Leaving out a key keeps its English default.
   */
  texts?: Partial<Texts>;
}

export class MarkdownExtension extends Extension {
  private readonly options: MarkdownExtensionOptions;
  private readonly texts: Partial<Texts>;

  public constructor(options: MarkdownExtensionOptions = {}) {
    super();
    this.options = options;
    this.texts = options.texts ?? {};
  }

  public override dependencies(): Array<Extension> {
    return [
      // ParagraphExtension needs to be first so that it is the default block.
      new ParagraphExtension(),
      // LinkReferenceExtension depends on a default LinkExtension, so it comes
      // before the configured one, which then replaces it.
      new LinkReferenceExtension(),
      // LinkExtension needs to come before other marks so that links wrap them.
      new LinkExtension({ ...this.options.link, texts: this.texts }),
      new BlockquoteExtension(),
      new BreakExtension(),
      new CodeBlockExtension({ texts: this.texts }),
      new DefinitionExtension(),
      new HeadingExtension(),
      new HorizontalRuleExtension(),
      // As with LinkReferenceExtension
      new ImageReferenceExtension(),
      new ImageExtension({ ...this.options.image, texts: this.texts }),
      new InlineCodeExtension(),
      // ItalicExtension needs to come before BoldExtension so that bold italic text serializes as ***text***.
      new ItalicExtension(),
      new BoldExtension(),
      new ListItemExtension(),
      new OrderedListExtension(),
      new RootExtension(),
      new TextExtension(),
      new UnorderedListExtension(),
    ];
  }

  public override unifiedInitializationHook(
    processor: UnifiedProcessor,
  ): UnifiedProcessor {
    return processor.use(remarkParse).use(remarkStringify, {
      // The default, "-", clashes with `rule`: "- ---" is a thematic break.
      bulletOther: "+",
      fences: true,
      listItemIndent: "one",
      rule: "-",
    }) as unknown as UnifiedProcessor;
  }
}
