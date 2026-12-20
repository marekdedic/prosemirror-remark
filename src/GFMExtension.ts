import { Extension } from "prosemirror-unified";

import {
  MarkdownExtension,
  type MarkdownExtensionOptions,
} from "./MarkdownExtension";
import { ExtendedAutolinkExtension } from "./syntax-extensions/ExtendedAutolinkExtension";
import { StrikethroughExtension } from "./syntax-extensions/StrikethroughExtension";
import {
  TableExtension,
  type TableExtensionOptions,
} from "./syntax-extensions/TableExtension";
import { TaskListItemExtension } from "./syntax-extensions/TaskListItemExtension";

export interface GFMExtensionOptions extends MarkdownExtensionOptions {
  table?: Omit<TableExtensionOptions, "texts">;
}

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
      new TableExtension({
        ...this.options.table,
        texts: this.options.texts ?? {},
      }),
      new TaskListItemExtension(),
    ];
  }
}
