import { describe, expect, test } from "vitest";

import { BlockquoteExtension } from "../../src/extensions/BlockquoteExtension";
import { InlineCodeExtension } from "../../src/extensions/InlineCodeExtension";
import { createExtensionFixture } from "../utils/fixture";
import { u } from "../utils/unist";

describe("BlockquoteExtension", () => {
  const fx = createExtensionFixture(new BlockquoteExtension());
  const fxWithInlineCode = createExtensionFixture(new BlockquoteExtension(), [
    new InlineCodeExtension(),
  ]);

  test("handles the `blockquote` unist node", () => {
    expect(fx).toHandleUnistNode("blockquote");
  });

  test("provides the `blockquote` ProseMirror node", () => {
    expect(fx).toProvideNode("blockquote");
  });

  describe("converts unist -> ProseMirror", () => {
    test("single paragraph", () => {
      expect(fx).toConvertUnistNode(
        u("blockquote", u("paragraph", "Hello World!")),
        (b) => [b.blockquote(b.p("Hello World!"))],
      );
    });
  });

  describe("converts ProseMirror -> unist", () => {
    test("single paragraph", () => {
      expect(fx).toConvertProseMirrorNode(
        (b) => b.blockquote(b.p("Hello World!")),
        [u("blockquote", u("paragraph", "Hello World!"))],
      );
    });
  });

  describe("keymap `Mod->` wraps in a blockquote", () => {
    test("empty paragraph", () => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        "{Mod->}",
        (b) => [b.blockquote(b.p("<cursor>"))],
        ">",
      );
    });

    test("cursor selection", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("ab<cursor>cd")],
        "cursor",
        "{Mod->}",
        (b) => [b.blockquote(b.p("ab<cursor>cd"))],
        "> abcd",
      );
    });

    test("range selection", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("<from>ab<to>cd")],
        { anchor: "from", head: "to" },
        "{Mod->}",
        (b) => [b.blockquote(b.p("<anchor>ab<head>cd"))],
        "> abcd",
      );
    });
  });

  describe("input rules", () => {
    test.each([
      ["> Hello World!"],
      [" > Hello World!"],
      ["  > Hello World!"],
      ["   > Hello World!"],
    ])("matches %j", (input) => {
      expect(fx).toTransformBlockInput(
        input,
        (b) => [b.blockquote(b.p("Hello World!"))],
        "> Hello World!",
      );
    });

    test("`>` followed by `Enter` stays text", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("<cursor>")],
        "cursor",
        ">{Enter}",
        (b) => [b.p(">"), b.p("<cursor>")],
        "\\>",
      );
    });

    test("inline code `>` followed by a space stays inline code", () => {
      expect(fxWithInlineCode).toTransformInput(
        (b) => [b.p(b.code(">"), "<cursor>")],
        "cursor",
        " ",
        (b) => [b.p(b.code(">"), " <cursor>")],
        "`>`&#x20;",
      );
    });
  });

  test("parses DOM", () => {
    expect(fx).toParseDOM("<blockquote><p>Hello</p></blockquote>", (b) => [
      b.blockquote(b.p("Hello")),
    ]);
  });

  test("renders DOM", () => {
    expect(fx).toRenderDOM(
      (b) => [b.blockquote(b.p("Hello"))],
      "<blockquote><p>Hello</p></blockquote>",
    );
  });
});
