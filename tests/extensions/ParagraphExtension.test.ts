import { describe, expect, test } from "vitest";

import { BreakExtension } from "../../src/extensions/BreakExtension";
import { ParagraphExtension } from "../../src/extensions/ParagraphExtension";
import { createExtensionFixture } from "../utils/fixture";
import "../utils/matchers";
import { u } from "../utils/unist";

describe("ParagraphExtension", () => {
  const fx = createExtensionFixture(new ParagraphExtension());
  const fxWithBreak = createExtensionFixture(new ParagraphExtension(), [
    new BreakExtension(),
  ]);

  test("handles the `paragraph` unist node", () => {
    expect(fx).toHandleUnistNode("paragraph");
  });

  test("provides the `paragraph` ProseMirror node", () => {
    expect(fx).toProvideNode("paragraph");
  });

  describe("converts unist -> ProseMirror", () => {
    test("empty", () => {
      expect(fx).toConvertUnistNode(u("paragraph"), (b) => [b.p()]);
    });

    test("with content", () => {
      expect(fx).toConvertUnistNode(u("paragraph", "Hello World!"), (b) => [
        b.p("Hello World!"),
      ]);
    });
  });

  describe("converts ProseMirror -> unist", () => {
    test("empty", () => {
      expect(fx).toConvertProseMirrorNode((b) => b.p(), [u("paragraph")]);
    });

    test("with content", () => {
      expect(fx).toConvertProseMirrorNode(
        (b) => b.p("Hello World!"),
        [u("paragraph", "Hello World!")],
      );
    });
  });

  describe("hard breaks", () => {
    test("`Mod-Enter` at the end of a paragraph is left out", () => {
      expect(fxWithBreak).toTransformInput(
        (b) => [b.p("a<cursor>")],
        "cursor",
        "{Mod-Enter}",
        (b) => [b.p("a", b.br())],
        "a",
      );
    });

    test("several trailing hard breaks are left out", () => {
      expect(fxWithBreak).toConvertProseMirrorNode(
        (b) => b.p("a", b.br(), "b", b.br(), b.br()),
        [u("paragraph", "a", { type: "break" }, "b")],
      );
    });

    test("a paragraph with only a hard break is empty", () => {
      expect(fxWithBreak).toConvertProseMirrorNode(
        (b) => b.p(b.br()),
        [u("paragraph")],
      );
    });

    test("a paragraph with only a hard break serializes as an empty one", () => {
      expect(fxWithBreak).toTransformInput(
        (b) => [b.p("a"), b.p("<cursor>")],
        "cursor",
        "{Mod-Enter}",
        (b) => [b.p("a"), b.p(b.br())],
        "a",
      );
    });
  });
});
