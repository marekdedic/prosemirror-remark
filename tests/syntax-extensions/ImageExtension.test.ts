import {
  type Command,
  EditorState,
  NodeSelection,
  type Selection,
  TextSelection,
} from "prosemirror-state";
import { describe, expect, test } from "vitest";

import { CodeBlockExtension } from "../../src/syntax-extensions/CodeBlockExtension";
import {
  ImageExtension,
  openImageEditor,
  setImage,
} from "../../src/syntax-extensions/ImageExtension";
import { InlineCodeExtension } from "../../src/syntax-extensions/InlineCodeExtension";
import {
  createExtensionFixture,
  createTestProseMirrorUnified,
} from "../utils/fixture";
import "../utils/matchers";

const pmu = createTestProseMirrorUnified(new ImageExtension(), [
  new CodeBlockExtension(),
  new InlineCodeExtension(),
]);

function apply(
  markdown: string,
  selection: (state: EditorState) => Selection,
  command: Command,
): { applies: boolean; markdown: string; selection: Selection } {
  const doc = pmu.parse(markdown);
  let state = EditorState.create({ doc, plugins: pmu.plugins() });
  state = state.apply(state.tr.setSelection(selection(state)));
  let result = state;
  const applies = command(state, (tr) => {
    result = state.apply(tr);
  });
  return {
    applies,
    markdown: pmu.serialize(result.doc).trimEnd(),
    selection: result.selection,
  };
}

function caret(pos: number): (state: EditorState) => Selection {
  return (state) => TextSelection.create(state.doc, pos);
}

function node(pos: number): (state: EditorState) => Selection {
  return (state) => NodeSelection.create(state.doc, pos);
}

describe("ImageExtension", () => {
  const fx = createExtensionFixture(new ImageExtension());

  test("handles the `image` unist node", () => {
    expect(fx).toHandleUnistNode("image");
  });

  test("provides the `image` ProseMirror node", () => {
    expect(fx).toProvideNode("image");
  });

  describe("matches unist nodes", () => {
    test("matches `image` with a url", () => {
      expect(fx).toMatchUnistNode({
        type: "image",
        url: "https://example.test",
      });
    });

    test("matches `image` with an alt", () => {
      expect(fx).toMatchUnistNode({
        alt: "Awesome image",
        type: "image",
        url: "https://example.test",
      });
    });

    test("matches `image` with a title", () => {
      expect(fx).toMatchUnistNode({
        alt: "Awesome image",
        title: "Image title",
        type: "image",
        url: "https://example.test",
      });
    });

    test("does not match other nodes", () => {
      expect(fx).not.toMatchUnistNode({ type: "other" });
    });
  });

  describe("converts unist -> ProseMirror", () => {
    test("with a url", () => {
      expect(fx).toConvertUnistNode(
        { type: "image", url: "https://example.test" },
        (b) => [b.img({ src: "https://example.test" })],
      );
    });

    test("with an alt", () => {
      expect(fx).toConvertUnistNode(
        {
          alt: "Awesome image",
          type: "image",
          url: "https://example.test",
        },
        (b) => [
          b.img({
            alt: "Awesome image",
            src: "https://example.test",
          }),
        ],
      );
    });

    test("with a title", () => {
      expect(fx).toConvertUnistNode(
        {
          alt: "Awesome image",
          title: "Image title",
          type: "image",
          url: "https://example.test",
        },
        (b) => [
          b.img({
            alt: "Awesome image",
            src: "https://example.test",
            title: "Image title",
          }),
        ],
      );
    });
  });

  describe("matches ProseMirror nodes", () => {
    test("with a src", () => {
      expect(fx).toMatchProseMirrorNode((b) =>
        b.img({ src: "https://example.test" }),
      );
    });

    test("with an alt", () => {
      expect(fx).toMatchProseMirrorNode((b) =>
        b.img({
          alt: "Awesome image",
          src: "https://example.test",
        }),
      );
    });

    test("with a title", () => {
      expect(fx).toMatchProseMirrorNode((b) =>
        b.img({
          alt: "Awesome image",
          src: "https://example.test",
          title: "Image title",
        }),
      );
    });
  });

  describe("converts ProseMirror -> unist", () => {
    test("with a src", () => {
      expect(fx).toConvertProseMirrorNode(
        (b) => b.img({ src: "https://example.test" }),
        [{ type: "image", url: "https://example.test" }],
      );
    });

    test("with an alt", () => {
      expect(fx).toConvertProseMirrorNode(
        (b) =>
          b.img({
            alt: "Awesome image",
            src: "https://example.test",
          }),
        [
          {
            alt: "Awesome image",
            type: "image",
            url: "https://example.test",
          },
        ],
      );
    });

    test("with a title", () => {
      expect(fx).toConvertProseMirrorNode(
        (b) =>
          b.img({
            alt: "Awesome image",
            src: "https://example.test",
            title: "Image title",
          }),
        [
          {
            alt: "Awesome image",
            title: "Image title",
            type: "image",
            url: "https://example.test",
          },
        ],
      );
    });
  });

  describe("parses DOM", () => {
    test("with a src", () => {
      expect(fx).toParseDOM(
        '<p><img src="https://example.test/i.png"></p>',
        (b) => [b.p(b.img({ src: "https://example.test/i.png" }))],
      );
    });

    test("with alt and title", () => {
      expect(fx).toParseDOM(
        '<p><img src="https://example.test/i.png" alt="Alt" title="Title"></p>',
        (b) => [
          b.p(
            b.img({
              alt: "Alt",
              src: "https://example.test/i.png",
              title: "Title",
            }),
          ),
        ],
      );
    });

    test("without a source", () => {
      expect(fx).toParseDOM('<p><img alt="No source"></p>', (b) => [b.p()]);
    });
  });

  test("renders DOM", () => {
    expect(fx).toRenderDOM(
      (b) => [b.p(b.img({ src: "https://example.test/i.png" }))],
      '<p><img src="https://example.test/i.png"></p>',
    );
  });

  describe("setImage", () => {
    test("sets the URL of the selected image", () => {
      expect(
        apply(
          "a ![alt](https://a.test) b",
          node(3),
          setImage({ src: "b.png" }),
        ),
      ).toMatchObject({ markdown: "a ![alt](b.png) b" });
    });

    test("keeps the alt text and title when they're left out", () => {
      expect(
        apply('![alt](a.png "T")', node(1), setImage({ src: "b.png" })),
      ).toMatchObject({ markdown: '![alt](b.png "T")' });
    });

    test("sets the alt text and title", () => {
      expect(
        apply(
          "![alt](a.png)",
          node(1),
          setImage({ alt: "New", src: "a.png", title: "T" }),
        ),
      ).toMatchObject({ markdown: '![New](a.png "T")' });
    });

    test("clears the alt text and title with an empty value", () => {
      expect(
        apply(
          '![alt](a.png "T")',
          node(1),
          setImage({ alt: "", src: "a.png", title: "" }),
        ),
      ).toMatchObject({ markdown: "![](a.png)" });
    });

    test("keeps the image selected", () => {
      const result = apply(
        "a ![alt](a.png) b",
        node(3),
        setImage({ src: "b" }),
      );

      expect(result.selection).toBeInstanceOf(NodeSelection);
      expect(result.selection.from).toBe(3);
    });

    test("keeps an image whose URL is cleared", () => {
      expect(
        apply("![alt](a.png)", node(1), setImage({ src: "" })),
      ).toMatchObject({ markdown: "![alt]()" });
    });

    test("trims the URL", () => {
      expect(
        apply("![alt](a.png)", node(1), setImage({ src: " b.png\n" })),
      ).toMatchObject({ markdown: "![alt](b.png)" });
    });

    test("inserts an image at the caret and selects it", () => {
      const result = apply(
        "a b",
        caret(2),
        setImage({ alt: "Alt", src: "i.png", title: "T" }),
      );

      expect(result).toMatchObject({ markdown: 'a![Alt](i.png "T") b' });
      expect(result.selection).toBeInstanceOf(NodeSelection);
      expect(result.selection.from).toBe(2);
    });

    test("doesn't insert an image without a URL", () => {
      expect(apply("a b", caret(2), setImage({ src: " " })).applies).toBe(
        false,
      );
    });

    test("doesn't apply over a text selection", () => {
      expect(
        apply(
          "a b",
          (state) => TextSelection.create(state.doc, 1, 3),
          setImage({ src: "i.png" }),
        ).applies,
      ).toBe(false);
    });

    test("doesn't apply in a code block", () => {
      expect(
        apply("```\nab\n```", caret(2), setImage({ src: "i.png" })).applies,
      ).toBe(false);
    });

    test("doesn't apply in inline code", () => {
      expect(
        apply("a `bc` d", caret(4), setImage({ src: "i.png" })).applies,
      ).toBe(false);
    });

    test("applies without dispatching when nothing changes", () => {
      const doc = pmu.parse("![alt](a.png)");
      const state = EditorState.create({
        doc,
        selection: NodeSelection.create(doc, 1),
      });
      let dispatched = false;

      expect(
        setImage({ src: "a.png" })(state, () => {
          dispatched = true;
        }),
      ).toBe(true);
      expect(dispatched).toBe(false);
    });

    test.each([
      ["a b.png", "<a b.png>"],
      ["a(b).png", "a\\(b\\).png"],
      ["a<b>.png", "a<b>.png"],
      ["ä.png", "ä.png"],
    ])("round-trips the URL %s", (src, written) => {
      const result = apply("x", caret(1), setImage({ src }));

      expect(result).toMatchObject({ markdown: `![](${written})x` });
      expect(
        pmu.parse(result.markdown).firstChild?.firstChild?.attrs["src"],
      ).toBe(src);
    });

    test.each(["a]b", "a\\b", "a*b*", "a\nb", "ä"])(
      "round-trips the alt text %j",
      (alt) => {
        const result = apply("x", caret(1), setImage({ alt, src: "i.png" }));

        expect(
          pmu.parse(result.markdown).firstChild?.firstChild?.attrs["alt"],
        ).toBe(alt);
      },
    );

    test.each(['a"b', "a\\b", "a\nb", "a)b", "ä"])(
      "round-trips the title %j",
      (title) => {
        const result = apply("x", caret(1), setImage({ src: "i.png", title }));

        expect(
          pmu.parse(result.markdown).firstChild?.firstChild?.attrs["title"],
        ).toBe(title);
      },
    );
  });

  describe("openImageEditor", () => {
    test("applies to a selected image without a view", () => {
      expect(apply("![alt](a.png)", node(1), openImageEditor()).applies).toBe(
        false,
      );

      const doc = pmu.parse("![alt](a.png)");
      const state = EditorState.create({
        doc,
        plugins: pmu.plugins(),
        selection: NodeSelection.create(doc, 1),
      });

      expect(openImageEditor()(state)).toBe(true);
    });

    test("applies at a caret without a view", () => {
      const doc = pmu.parse("a b");
      const state = EditorState.create({
        doc,
        plugins: pmu.plugins(),
        selection: TextSelection.create(doc, 2),
      });

      expect(openImageEditor()(state)).toBe(true);
    });

    test("doesn't apply in a code block", () => {
      const doc = pmu.parse("```\nab\n```");
      const state = EditorState.create({
        doc,
        plugins: pmu.plugins(),
        selection: TextSelection.create(doc, 2),
      });

      expect(openImageEditor()(state)).toBe(false);
    });

    test("doesn't apply with the popover turned off", () => {
      const off = createTestProseMirrorUnified(
        new ImageExtension({ editor: false }),
      );
      const doc = off.parse("a b");
      const state = EditorState.create({
        doc,
        plugins: off.plugins(),
        selection: TextSelection.create(doc, 2),
      });

      expect(openImageEditor()(state)).toBe(false);
    });
  });
});
