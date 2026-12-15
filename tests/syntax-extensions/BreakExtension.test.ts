import { toggleMark } from "prosemirror-commands";
import { NodeSelection } from "prosemirror-state";
import { ProseMirrorUnified } from "prosemirror-unified";
import { afterEach, describe, expect, test, vi } from "vitest";

import { BoldExtension } from "../../src/syntax-extensions/BoldExtension";
import { BreakExtension } from "../../src/syntax-extensions/BreakExtension";
import { ItalicExtension } from "../../src/syntax-extensions/ItalicExtension";
import { LinkExtension } from "../../src/syntax-extensions/LinkExtension";
import { ParagraphExtension } from "../../src/syntax-extensions/ParagraphExtension";
import { RootExtension } from "../../src/syntax-extensions/RootExtension";
import { StrikethroughExtension } from "../../src/syntax-extensions/StrikethroughExtension";
import { TextExtension } from "../../src/syntax-extensions/TextExtension";
import { createExtensionFixture } from "../utils/fixture";
import { ParserProviderExtension } from "../utils/ParserProviderExtension";
import "../utils/matchers";

/*
 * The Ctrl-Enter binding depends on a global, so it can't be expressed through
 * the tester - the keymap has to be built with navigator stubbed.
 */
function keymapKeys(): Array<string> {
  const pmu = new ProseMirrorUnified([
    new ParserProviderExtension(),
    new RootExtension(),
    new ParagraphExtension(),
    new TextExtension(),
    new BreakExtension(),
  ]);
  return Object.keys(new BreakExtension().proseMirrorKeymap(pmu.schema()));
}

describe("BreakExtension keymap", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("Binds Ctrl-Enter on a Mac", () => {
    expect.assertions(1);

    vi.stubGlobal("navigator", { platform: "MacIntel" });

    expect(keymapKeys()).toStrictEqual([
      "Mod-Enter",
      "Shift-Enter",
      "Ctrl-Enter",
    ]);
  });

  test("Binds Ctrl-Enter on an iPhone", () => {
    expect.assertions(1);

    vi.stubGlobal("navigator", { platform: "iPhone" });

    expect(keymapKeys()).toContain("Ctrl-Enter");
  });

  test("Doesn't bind Ctrl-Enter off a Mac", () => {
    expect.assertions(1);

    vi.stubGlobal("navigator", { platform: "Linux x86_64" });

    expect(keymapKeys()).toStrictEqual(["Mod-Enter", "Shift-Enter"]);
  });

  test("Doesn't bind Ctrl-Enter without a navigator", () => {
    expect.assertions(1);

    vi.stubGlobal("navigator", undefined);

    expect(keymapKeys()).toStrictEqual(["Mod-Enter", "Shift-Enter"]);
  });
});

describe("BreakExtension", () => {
  const fx = createExtensionFixture(new BreakExtension());
  const fxWithBold = createExtensionFixture(new BreakExtension(), [
    new BoldExtension(),
  ]);
  const fxWithLink = createExtensionFixture(new BreakExtension(), [
    new LinkExtension(),
  ]);
  const fxWithMarks = createExtensionFixture(new BreakExtension(), [
    new ItalicExtension(),
    new BoldExtension(),
    new StrikethroughExtension(),
  ]);

  test("handles the `break` unist node", () => {
    expect(fx).toHandleUnistNode("break");
  });

  test("provides the `hard_break` ProseMirror node", () => {
    expect(fx).toProvideNode("hard_break");
  });

  describe("matches unist nodes", () => {
    test("matches `break`", () => {
      expect(fx).toMatchUnistNode({ type: "break" });
    });

    test("does not match `hard_break`", () => {
      expect(fx).not.toMatchUnistNode({ type: "hard_break" });
    });

    test("does not match other nodes", () => {
      expect(fx).not.toMatchUnistNode({ type: "other" });
    });
  });

  test("converts unist -> ProseMirror", () => {
    expect(fx).toConvertUnistNode({ type: "break" }, (b) => [b.br()]);
  });

  test("matches a `hard_break` ProseMirror node", () => {
    expect(fx).toMatchProseMirrorNode((b) => b.br());
  });

  test("converts ProseMirror -> unist", () => {
    expect(fx).toConvertProseMirrorNode(
      (b) => b.p("a", b.br(), "b"),
      [
        {
          children: [
            { type: "text", value: "a" },
            { type: "break" },
            { type: "text", value: "b" },
          ],
          type: "paragraph",
        },
      ],
    );
  });

  test("keymap `Mod-Enter` inserts a hard break", () => {
    expect(fx).toTransformInput(
      (b) => [b.p("He<cursor>llo")],
      "cursor",
      "{Mod-Enter}",
      (b) => [b.p("He", b.br(), "llo")],
      "He\\\nllo",
    );
  });

  test.each(["Mod-Enter", "Shift-Enter"])(
    "keymap `%s` replaces the whole document",
    (key) => {
      expect(fx).toTransformInput(
        (b) => [b.p("Hello"), b.p("world")],
        "all",
        `{${key}}a`,
        (b) => [b.p(b.br(), "a")],
        "\\\na",
      );
    },
  );

  test("keymap `Mod-Enter` inserts the hard break without marks at the end of bold text", () => {
    expect(fxWithBold).toTransformInput(
      (b) => [b.p("a", b.strong("b<cursor>"))],
      "cursor",
      "{Mod-Enter}c",
      (b) => [b.p("a", b.strong("b"), b.br(), b.strong("c"))],
      "a**b**\\\n**c**",
    );
  });

  test("keymap `Mod-Enter` keeps the hard break inside bold text", () => {
    expect(fxWithBold).toTransformInput(
      (b) => [b.p(b.strong("He<cursor>llo"))],
      "cursor",
      "{Mod-Enter}",
      (b) => [b.p(b.strong("He", b.br(), "llo"))],
      "**He\\\nllo**",
    );
  });

  test("keymap `Mod-Enter` keeps the hard break inside a link", () => {
    expect(fxWithLink).toTransformInput(
      (b) => [b.p(b.link({ href: "https://example.com" }, "He<cursor>llo"))],
      "cursor",
      "{Mod-Enter}",
      (b) => [
        b.p(b.link({ href: "https://example.com" }, "He", b.br(), "llo")),
      ],
      "[He\\\nllo](https://example.com)",
    );
  });

  test("keymap `Mod-Enter` keeps marks across a replaced selection for the text after the hard break", () => {
    expect(fxWithBold).toTransformInput(
      (b) => [b.p("a", b.strong("<from>bc<to>"), "d")],
      { anchor: "from", head: "to" },
      "{Mod-Enter}x",
      (b) => [b.p("a", b.br(), b.strong("x"), "d")],
      "a\\\n**x**d",
    );
  });

  test("keymap `Mod-Enter` keeps stored marks for the text after the hard break", () => {
    expect(fxWithBold).toTransformInput(
      (b) => [b.p("a<cursor>")],
      "cursor",
      "{Mod-b}{Mod-Enter}b",
      (b) => [b.p("a", b.br(), b.strong("b"))],
      "a\\\n**b**",
    );
  });

  test("keymap `Mod-Enter` reports applicability", () => {
    expect(fx).toReportKeymapApplicability(
      (b) => [b.p("He<cursor>llo")],
      "cursor",
      "Mod-Enter",
      true,
    );
  });

  test("keymap `Mod-Enter` doesn't apply on a selected block", () => {
    expect(fx).toReportKeymapApplicability(
      (b) => [b.p("a")],
      (doc) => NodeSelection.create(doc, 0),
      "Mod-Enter",
      false,
    );
  });

  test("parses DOM", () => {
    expect(fx).toParseDOM("<p>Hello<br>World</p>", (b) => [
      b.p("Hello", b.br(), "World"),
    ]);
  });

  test("renders DOM", () => {
    expect(fx).toRenderDOM(
      (b) => [b.p("Hello", b.br(), "World")],
      "<p>Hello<br>World</p>",
    );
  });

  describe("at the end of a mark", () => {
    test.each([
      ["strong", "**a**\\\nc"],
      ["em", "*a*\\\nc"],
      ["strikethrough", "~~a~~\\\nc"],
    ] as const)(
      "is written after the closing %s delimiter",
      (mark, markdown) => {
        expect(fxWithMarks).toTransformCommand(
          (b) => [b.p("<from>a", b.br(), "<to>c")],
          { anchor: "from", head: "to" },
          toggleMark(fxWithMarks.schema.marks[mark]),
          (b) => [b.p(b[mark]("a", b.br()), "c")],
          markdown,
        );
      },
    );

    test.each([
      ["strong", "x**a**"],
      ["em", "x*a*"],
      ["strikethrough", "x~~a~~"],
    ] as const)(
      "is left out at the end of a paragraph in %s",
      (mark, markdown) => {
        expect(fxWithMarks).toTransformCommand(
          (b) => [b.p("x<from>a", b.br(), "<to>")],
          { anchor: "from", head: "to" },
          toggleMark(fxWithMarks.schema.marks[mark]),
          (b) => [b.p("x", b[mark]("a", b.br()))],
          markdown,
        );
      },
    );

    test("is left out at the end of nested marks", () => {
      expect(fxWithMarks).toConvertProseMirrorNode(
        (b) => b.p("x", b.strong(b.em("a", b.br()), b.br()), b.br()),
        [
          {
            children: [
              { type: "text", value: "x" },
              {
                children: [
                  {
                    children: [{ type: "text", value: "a" }],
                    type: "emphasis",
                  },
                ],
                type: "strong",
              },
            ],
            type: "paragraph",
          },
        ],
      );
    });

    test("is written without the mark when it is all the mark covers", () => {
      expect(fxWithMarks).toTransformCommand(
        (b) => [b.p("x<from>", b.br(), "<to>b")],
        { anchor: "from", head: "to" },
        toggleMark(fxWithMarks.schema.marks["strong"]),
        (b) => [b.p("x", b.strong(b.br()), "b")],
        "x\\\nb",
      );
    });

    test("is left out with the mark when it ends the paragraph", () => {
      expect(fxWithMarks).toConvertProseMirrorNode(
        (b) => b.p("a", b.br(), b.strong(b.br())),
        [{ children: [{ type: "text", value: "a" }], type: "paragraph" }],
      );
    });
  });
});
