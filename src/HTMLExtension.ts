import { Extension } from "prosemirror-unified";

import { HTMLBlockExtension } from "./html/HTMLBlockExtension";
import { HTMLInlineExtension } from "./html/HTMLInlineExtension";

export class HTMLExtension extends Extension {
  public override dependencies(): Array<Extension> {
    return [new HTMLBlockExtension(), new HTMLInlineExtension()];
  }
}
