import { Extension } from "prosemirror-unified";

import { HTMLBlockExtension } from "./syntax-extensions/HTMLBlockExtension";
import { HTMLInlineExtension } from "./syntax-extensions/HTMLInlineExtension";

export class HTMLExtension extends Extension {
  public override dependencies(): Array<Extension> {
    return [new HTMLBlockExtension(), new HTMLInlineExtension()];
  }
}
