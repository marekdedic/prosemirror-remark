import { Extension } from "prosemirror-unified";

import {
  MarkdownExtension,
  type MarkdownExtensionOptions,
} from "./MarkdownExtension";
import { ExtendedAutolinkExtension } from "./syntax-extensions/ExtendedAutolinkExtension";
import { StrikethroughExtension } from "./syntax-extensions/StrikethroughExtension";
import { TableExtension } from "./syntax-extensions/TableExtension";
import { TaskListItemExtension } from "./syntax-extensions/TaskListItemExtension";

export type GFMExtensionOptions = MarkdownExtensionOptions;

export class GFMExtension extends Extension {
  private readonly options: GFMExtensionOptions;

  public constructor(options: GFMExtensionOptions = {}) {
    super();
    this.options = options;
  }

  public override dependencies(): Array<Extension> {
    return [
      new MarkdownExtension(this.options),
      new ExtendedAutolinkExtension(),
      new StrikethroughExtension(),
      new TableExtension(),
      new TaskListItemExtension(),
    ];
  }
}
