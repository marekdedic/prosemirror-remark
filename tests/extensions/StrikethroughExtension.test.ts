import { describe, expect, test } from "vitest";

import { BoldExtension } from "../../src/extensions/BoldExtension";
import { ItalicExtension } from "../../src/extensions/ItalicExtension";
import { StrikethroughExtension } from "../../src/extensions/StrikethroughExtension";
import { createExtensionFixture } from "../utils/fixture";
import { u } from "../utils/unist";

describe("StrikethroughExtension", () => {
  const fx = createExtensionFixture(new StrikethroughExtension(), [
    new BoldExtension(),
    new ItalicExtension(),
  ]);

  test("handles the `delete` unist node", () => {
    expect(fx).toHandleUnistNode("delete");
  });

  test("provides the `strikethrough` ProseMirror mark", () => {
    expect(fx).toProvideMark("strikethrough");
  });

  describe("converts unist -> ProseMirror", () => {
    test("plain", () => {
      expect(fx).toConvertUnistNode(u("delete", "Hello World!"), (b) => [
        b.strikethrough("Hello World!"),
      ]);
    });

    test("delete wrapping emphasis", () => {
      expect(fx).toConvertUnistNode(
        u("delete", u("emphasis", "Hello World!")),
        (b) => [b.strikethrough(b.em("Hello World!"))],
      );
    });

    test("emphasis wrapping delete", () => {
      expect(fx).toConvertUnistNode(
        u("emphasis", u("delete", "Hello World!")),
        (b) => [b.em(b.strikethrough("Hello World!"))],
      );
    });

    test("delete wrapping strong", () => {
      expect(fx).toConvertUnistNode(
        u("delete", u("strong", "Hello World!")),
        (b) => [b.strikethrough(b.strong("Hello World!"))],
      );
    });

    test("strong wrapping delete", () => {
      expect(fx).toConvertUnistNode(
        u("strong", u("delete", "Hello World!")),
        (b) => [b.strong(b.strikethrough("Hello World!"))],
      );
    });
  });

  describe("converts ProseMirror -> unist", () => {
    test("plain", () => {
      expect(fx).toConvertProseMirrorNode(
        (b) => b.strikethrough("Hello World!"),
        [u("delete", "Hello World!")],
      );
    });

    test("strikethrough wrapping emphasis", () => {
      expect(fx).toConvertProseMirrorNode(
        (b) => b.strikethrough(b.em("Hello World!")),
        [u("emphasis", u("delete", "Hello World!"))],
      );
    });

    test("nested strikethrough and emphasis", () => {
      expect(fx).toConvertProseMirrorNode(
        (b) =>
          b.schema
            .text("Hello World!")
            .mark([b.schema.mark("strikethrough"), b.schema.mark("em")]),
        [u("delete", u("emphasis", "Hello World!"))],
      );
    });

    test("strikethrough wrapping strong", () => {
      expect(fx).toConvertProseMirrorNode(
        (b) => b.strikethrough(b.strong("Hello World!")),
        [u("strong", u("delete", "Hello World!"))],
      );
    });

    test("nested strikethrough and strong", () => {
      expect(fx).toConvertProseMirrorNode(
        (b) =>
          b.schema
            .text("Hello World!")
            .mark([b.schema.mark("strikethrough"), b.schema.mark("strong")]),
        [u("delete", u("strong", "Hello World!"))],
      );
    });
  });

  describe("input rules", () => {
    test.each([
      ["~~~js", "\\~\\~\\~js"],
      ["~~~~js", "\\~\\~\\~\\~js"],
    ])("does not match the code fence %j", (input, markdown) => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        input,
        (b) => [b.p(input)],
        markdown,
      );
    });

    test("does not match the code fence ~~~ followed by Enter", () => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        "~~~{Enter}",
        (b) => [b.p("~~~"), b.p("<cursor>")],
        "\\~\\~\\~",
      );
    });

    test("matches ~Test~", () => {
      expect(fx).toTransformInlineInput(
        "~Test~",
        (b) => [b.strikethrough("Test")],
        "~~Test~~",
      );
    });

    test("matches ~~Test~~", () => {
      expect(fx).toTransformInlineInput(
        "~~Test~~",
        (b) => [b.strikethrough("Test")],
        "~~Test~~",
      );
    });

    test("matches ~Hello World~", () => {
      expect(fx).toTransformInlineInput(
        "~Hello World~",
        (b) => [b.strikethrough("Hello World")],
        "~~Hello World~~",
      );
    });

    test("matches ~ across a paragraph break", () => {
      expect(fx).toTransformInlineInput(
        "~Test~{Enter}",
        (b) => [b.strikethrough("Test")],
        "~~Test~~",
      );
    });

    test("matches ~~ across a paragraph break", () => {
      expect(fx).toTransformInlineInput(
        "~~Test~~{Enter}",
        (b) => [b.strikethrough("Test")],
        "~~Test~~",
      );
    });

    test.each([
      ["~~a~", "\\~\\~a\\~"],
      ["~a~~", "\\~a\\~\\~"],
      ["~~~a~~", "\\~\\~\\~a\\~\\~"],
      ["~~a~~~", "\\~\\~a\\~\\~\\~"],
    ])("does not match the unbalanced strikethrough %j", (input, markdown) => {
      expect(fx).toTransformInlineInput(input, () => [input], markdown);
    });

    test("does not match a leading `~ `", () => {
      expect(fx).toTransformInlineInput(
        "~ ~Test~",
        (b) => ["~ ", b.strikethrough("Test")],
        "\\~ ~~Test~~",
      );
    });

    test("does not match a trailing ` ~`", () => {
      expect(fx).toTransformInlineInput(
        "~Test~ ~",
        (b) => [b.strikethrough("Test"), " ~"],
        "~~Test~~ \\~",
      );
    });

    test.each([
      ["\\~a\\~ ", "\\\\\\~a\\\\\\~&#x20;"],
      ["\\~\\~a\\~\\~ ", "\\\\\\~\\\\\\~a\\\\\\~\\\\\\~&#x20;"],
      ["~a\\~ ", "\\~a\\\\\\~&#x20;"],
      ["~~a\\~~ ", "\\~\\~a\\\\\\~\\~&#x20;"],
    ])("does not match escaped delimiters: %s", (input, md) => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        input,
        (b) => [b.p(input)],
        md,
      );
    });

    test.each([
      ["\\\\~a~ ", "\\\\", "a", "\\\\\\\\~~a~~&#x20;"],
      ["~~a\\\\~~ ", "", "a\\\\", "~~a\\\\\\\\~~&#x20;"],
    ])("matches unescaped delimiters: %s", (input, before, content, md) => {
      expect(fx).toTransformInput(
        (b) => [b.p()],
        "start",
        input,
        (b) => [b.p(before, b.strikethrough(content), " ")],
        md,
      );
    });
  });

  describe("parses DOM", () => {
    test("<s>", () => {
      expect(fx).toParseDOM("<p><s>Hello</s></p>", (b) => [
        b.p(b.strikethrough("Hello")),
      ]);
    });

    test("<del>", () => {
      expect(fx).toParseDOM("<p><del>Hello</del></p>", (b) => [
        b.p(b.strikethrough("Hello")),
      ]);
    });

    test("text-decoration: line-through", () => {
      expect(fx).toParseDOM(
        '<p><span style="text-decoration: line-through">Hello</span></p>',
        (b) => [b.p(b.strikethrough("Hello"))],
      );
    });

    test("text-decoration: underline line-through", () => {
      expect(fx).toParseDOM(
        '<p><span style="text-decoration: underline line-through">Hello</span></p>',
        (b) => [b.p(b.strikethrough("Hello"))],
      );
    });

    test("text-decoration: underline", () => {
      expect(fx).toParseDOM(
        '<p><span style="text-decoration: underline">Hello</span></p>',
        (b) => [b.p("Hello")],
      );
    });
  });

  test("renders DOM", () => {
    expect(fx).toRenderDOM(
      (b) => [b.p(b.strikethrough("Hello"))],
      "<p><s>Hello</s></p>",
    );
  });
});
