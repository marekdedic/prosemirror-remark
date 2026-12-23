import { Extension } from "prosemirror-unified";

import { StrikethroughExtension } from "./extensions/StrikethroughExtension";
import { ExtendedAutolinkExtension } from "./link/ExtendedAutolinkExtension";
import { TaskListItemExtension } from "./list/TaskListItemExtension";
import {
  MarkdownExtension,
  type MarkdownExtensionOptions,
} from "./MarkdownExtension";
import {
  TableExtension,
  type TableExtensionOptions,
} from "./table/TableExtension";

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
