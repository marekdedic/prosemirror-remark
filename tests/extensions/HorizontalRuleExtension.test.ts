import { NodeSelection } from "prosemirror-state";
import { describe, expect, test } from "vitest";

import { CodeBlockExtension } from "../../src/code-block/CodeBlockExtension";
import { BoldExtension } from "../../src/extensions/BoldExtension";
import { HorizontalRuleExtension } from "../../src/extensions/HorizontalRuleExtension";
import { InlineCodeExtension } from "../../src/extensions/InlineCodeExtension";
import { ItalicExtension } from "../../src/extensions/ItalicExtension";
import { createExtensionFixture } from "../utils/fixture";

describe("HorizontalRuleExtension", () => {
  const fx = createExtensionFixture(new HorizontalRuleExtension(), [
    new BoldExtension(),
    new ItalicExtension(),
  ]);
  const fxWithInlineCode = createExtensionFixture(
    new HorizontalRuleExtension(),
    [new InlineCodeExtension()],
  );

  const fxWithCodeBlock = createExtensionFixture(
    new HorizontalRuleExtension(),
    [new CodeBlockExtension()],
  );

  test("handles the `thematicBreak` unist node", () => {
    expect(fx).toHandleUnistNode("thematicBreak");
  });

  test("provides the `horizontal_rule` ProseMirror node", () => {
    expect(fx).toProvideNode("horizontal_rule");
  });

  test("converts unist -> ProseMirror", () => {
    expect(fx).toConvertUnistNode({ type: "thematicBreak" }, (b) => [b.hr()]);
  });

  test("converts ProseMirror -> unist", () => {
    expect(fx).toConvertProseMirrorNode(
      (b) => b.hr(),
      [{ type: "thematicBreak" }],
    );
  });

  describe("keymap `Mod-_` inserts a horizontal rule", () => {
    test("empty document", () => {
      expect(fx).toTransformInput(
        () => [],
        "start",
        "{Mod-_}",
        (b) => [b.hr()],
        "---",
      );
    });

    test("cursor selection", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("abc<cursor>def")],
        "cursor",
        "{Mod-_}",
        (b) => [b.p("abc"), b.hr(), b.p("<cursor>def")],
        "abc\n\n---\n\ndef",
      );
    });

    test("range selection", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("ab<from>cd<to>ef")],
        { anchor: "from", head: "to" },
        "{Mod-_}",
        (b) => [b.p("ab"), b.hr(), b.p("<cursor>ef")],
        "ab\n\n---\n\nef",
      );
    });
  });

  test("keymap `Mod-_` reports applicability", () => {
    expect(fx).toReportKeymapApplicability(
      (b) => [b.p("abc<cursor>def")],
      "cursor",
      "Mod-_",
      true,
    );
  });

  test("keymap `Mod-_` doesn't apply in a code block", () => {
    expect(fxWithCodeBlock).toReportKeymapApplicability(
      (b) => [b.code_block("abc<cursor>def")],
      "cursor",
      "Mod-_",
      false,
    );
  });

  test("keymap `Mod-_` replaces a selected block", () => {
    expect(fxWithCodeBlock).toTransformInput(
      (b) => [b.p("a"), b.code_block("b"), b.p("c")],
      (doc) => NodeSelection.create(doc, 3),
      "{Mod-_}",
      (b) => [b.p("a"), b.hr(), b.p("<cursor>c")],
      "a\n\n---\n\nc",
    );
  });

  describe("input rules", () => {
    test.each([
      ["***{Enter}"],
      ["---{Enter}"],
      ["___{Enter}"],
      [" ***{Enter}"],
      ["  ***{Enter}"],
      ["   ***{Enter}"],
    ])("matches %j", (input) => {
      expect(fx).toTransformBlockInput(
        input,
        (b) => [b.hr(), b.p("<cursor>")],
        "---",
      );
    });

    test("the cursor moves to the paragraph after the rule", () => {
      expect(fx).toTransformBlockInput(
        "---{Enter}a",
        (b) => [b.hr(), b.p("a")],
        "---\n\na",
      );
    });

    test("`Enter` in the middle of the line splits it", () => {
      expect(fx).toTransformInput(
        (b) => [b.p("---<cursor>a")],
        "cursor",
        "{Enter}",
        (b) => [b.p("---"), b.p("<cursor>a")],
        "\\---\n\na",
      );
    });

    test("does not match `*-*`", () => {
      expect(fx).toTransformBlockInput(
        "*-*{Enter}",
        (b) => [b.p(b.em("-")), b.p("<cursor>")],
        "*-*",
      );
    });

    test("does not match `*_*`", () => {
      expect(fx).toTransformBlockInput(
        "*_*{Enter}",
        (b) => [b.p(b.em("_")), b.p("<cursor>")],
        "*\\_*",
      );
    });

    test("does not match `* **`", () => {
      expect(fx).toTransformBlockInput(
        "* **{Enter}",
        (b) => [b.p("* **"), b.p("<cursor>")],
        "\\* \\*\\*",
      );
    });

    test("does not match `** *`", () => {
      expect(fx).toTransformBlockInput(
        "** *{Enter}",
        (b) => [b.p("** *"), b.p("<cursor>")],
        "\\*\\* \\*",
      );
    });

    test("does not match `a***`", () => {
      expect(fx).toTransformBlockInput(
        "a***{Enter}",
        (b) => [b.p("a***"), b.p("<cursor>")],
        "a\\*\\*\\*",
      );
    });

    test("does not match `***bold italic***`", () => {
      expect(fx).toTransformBlockInput(
        "***bold italic***",
        (b) => [b.p(b.strong("*bold italic"), "*<cursor>")],
        "**\\*bold italic**\\*",
      );
    });

    test.each([["***"], ["---"], ["___"]])(
      "inline code %j followed by `Enter` stays inline code",
      (line) => {
        expect(fxWithInlineCode).toTransformInput(
          (b) => [b.p(b.code(line), "<cursor>")],
          "cursor",
          "{Enter}a",
          (b) => [b.p(b.code(line)), b.p("a")],
          `\`${line}\`\n\na`,
        );
      },
    );
  });

  test("parses DOM", () => {
    expect(fx).toParseDOM("<hr>", (b) => [b.hr()]);
  });

  test("renders DOM", () => {
    expect(fx).toRenderDOM((b) => [b.hr()], "<div><hr></div>");
  });
});
