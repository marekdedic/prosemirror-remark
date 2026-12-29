import { EditorState, TextSelection } from "prosemirror-state";
import { ProseMirrorUnified } from "prosemirror-unified";
import { expect, test } from "vitest";
import { renderProseMirror } from "vitest-prosemirror";

import { openImageEditor } from "../src/image/ImageExtension";
import { openLinkEditor } from "../src/link/LinkExtension";
import { MarkdownExtension } from "../src/MarkdownExtension";
import { createBuilders } from "./utils/fixture";
import { enterImageUrl, typeInField } from "./utils/node-view";

const pmu = new ProseMirrorUnified([new MarkdownExtension()]);
const b = createBuilders(pmu.schema());

const parsedDoc = b.doc(
  b.blockquote(b.p("Inside a blockquote")),
  b.p("Paragraph with a", b.br(), "hard break"),
  b.code_block("Code"),
  b.heading("Hello"),
  b.hr(),
  b.p(b.img({ alt: "Awesome image", src: "https://example.test" })),
  b.p(b.img({ alt: "Image 2", src: "https://img2.test" })),
  b.ol(b.li(b.p("Ordered list"))),
  b.ul(b.li(b.p("Unordered list"))),
  b.p(
    "A text with a ",
    b.strong("bold part"),
    ", some ",
    b.code("inline code"),
    ", a bit ",
    b.em("that is italic"),
    ", one ",
    b.link({ href: "https://example.test" }, "link"),
    " and another ",
    b.link({ href: "https://link2.test" }, "type of link"),
    ".",
  ),
);

const serializedDoc = b.doc(
  b.blockquote(b.p("Inside a blockquote")),
  b.p("Paragraph with a", b.br(), "hard break"),
  b.code_block("Code"),
  b.heading("Hello"),
  b.hr(),
  b.p(b.img({ alt: "Awesome image", src: "https://example.test" })),
  b.ol(b.li(b.p("Ordered list"))),
  b.ul(b.li(b.p("Unordered list"))),
  b.p(
    "A text with a ",
    b.strong("bold part"),
    ", some ",
    b.code("inline code"),
    ", a bit ",
    b.em("that is italic"),
    ", one ",
    b.link({ href: "https://example.test" }, "link"),
    ".",
  ),
);

test("unist -> ProseMirror conversion", () => {
  expect(
    pmu.parse(
      "> Inside a blockquote\n" +
        "\n" +
        "Paragraph with a  \n" +
        "hard break\n" +
        "```\nCode\n```\n" +
        "# Hello\n" +
        "***\n" +
        "![Awesome image](https://example.test)\n" +
        "\n" +
        "![Image 2][img2]\n" +
        "\n" +
        "[img2]: https://img2.test\n" +
        "\n" +
        "1. Ordered list\n" +
        "\n" +
        "- Unordered list\n" +
        "\n" +
        "A text with a **bold part**, some `inline code`, a bit *that is italic*, one [link](https://example.test) and another [type of link][link2].\n" +
        "\n" +
        "[link2]: https://link2.test",
    ),
  ).toEqualProseMirrorNode(parsedDoc);
});

test("keeps an image in a heading", () => {
  const markdown = "# a ![x](https://example.test) b\n";

  const doc = pmu.parse(markdown);

  expect(doc).toEqualProseMirrorNode(
    b.doc(
      b.heading(
        { level: 1 },
        "a ",
        b.img({ alt: "x", src: "https://example.test" }),
        " b",
      ),
    ),
  );
  expect(pmu.serialize(doc)).toBe(markdown);
});

test.each([
  ["**_nested_**", b.strong(b.em("nested"))],
  ["_**nested**_", b.em(b.strong("nested"))],
  [
    "**[nested](https://example.test)**",
    b.strong(b.link({ href: "https://example.test" }, "nested")),
  ],
  [
    "_[nested](https://example.test)_",
    b.em(b.link({ href: "https://example.test" }, "nested")),
  ],
  ["**`nested`**", b.strong(b.code("nested"))],
])("unist -> ProseMirror conversion of nested marks %s", (markdown, marked) => {
  const parsed = pmu.parse(markdown);

  expect(() => {
    parsed.check();
  }).not.toThrow();
  expect(parsed).toEqualProseMirrorNode(b.doc(b.p(marked)));
});

test.each([
  ["a hard break", b.p(b.code("a", b.br(), "b")), "`a`\\\n`b`\n"],
  ["only a hard break", b.p("a", b.code(b.br()), "b"), "a\\\nb\n"],
  [
    "an image",
    b.p(b.code("a", b.img({ alt: "x", src: "https://i.test" }))),
    "`a`![x](https://i.test)\n",
  ],
  [
    "only an image",
    b.p(b.code(b.img({ alt: "x", src: "https://i.test" }))),
    "![x](https://i.test)\n",
  ],
])(
  "ProseMirror -> unist conversion of inline code on %s",
  (_, paragraph, markdown) => {
    const node = b.doc(paragraph);

    expect(() => {
      node.check();
    }).not.toThrow();
    expect(pmu.serialize(node)).toBe(markdown);
  },
);

test.each([
  [
    "[a **bold** part](https://example.test)",
    b.p(
      b.link({ href: "https://example.test" }, "a ", b.strong("bold"), " part"),
    ),
  ],
  [
    "[an *italic* part](https://example.test)",
    b.p(
      b.link({ href: "https://example.test" }, "an ", b.em("italic"), " part"),
    ),
  ],
  [
    "[some `code` here](https://example.test)",
    b.p(
      b.link(
        { href: "https://example.test" },
        "some ",
        b.code("code"),
        " here",
      ),
    ),
  ],
  [
    "[**bold** and *italic*](https://example.test)",
    b.p(
      b.link(
        { href: "https://example.test" },
        b.strong("bold"),
        " and ",
        b.em("italic"),
      ),
    ),
  ],
  [
    '[a **bold** part](https://example.test "Title")',
    b.p(
      b.link(
        { href: "https://example.test", title: "Title" },
        "a ",
        b.strong("bold"),
        " part",
      ),
    ),
  ],
  [
    "[an ![image](https://img.test)](https://example.test)",
    b.p(
      b.link(
        { href: "https://example.test" },
        "an ",
        b.img({ alt: "image", src: "https://img.test" }),
      ),
    ),
  ],
  [
    "[a\\\nbreak](https://example.test)",
    b.p(b.link({ href: "https://example.test" }, "a", b.br(), "break")),
  ],
  ["**a *nested* part**", b.p(b.strong("a ", b.em("nested"), " part"))],
  ["*a **nested** part*", b.p(b.em("a ", b.strong("nested"), " part"))],
  [
    "**a [link](https://example.test) part**",
    b.p(
      b.strong("a ", b.link({ href: "https://example.test" }, "link"), " part"),
    ),
  ],
  ["**a\\\nbreak**", b.p(b.strong("a", b.br(), "break"))],
  [
    "# [a **bold** part](https://example.test)",
    b.heading(
      b.link({ href: "https://example.test" }, "a ", b.strong("bold"), " part"),
    ),
  ],
  [
    "[one](https://one.test)[two](https://two.test)",
    b.p(
      b.link({ href: "https://one.test" }, "one"),
      b.link({ href: "https://two.test" }, "two"),
    ),
  ],
  [
    '[one](https://example.test "Title")[two](https://example.test)',
    b.p(
      b.link({ href: "https://example.test", title: "Title" }, "one"),
      b.link({ href: "https://example.test" }, "two"),
    ),
  ],
])("mark spanning several nodes %s", (markdown, block) => {
  const node = b.doc(block);

  expect(pmu.parse(markdown)).toEqualProseMirrorNode(node);
  expect(pmu.serialize(node)).toBe(`${markdown}\n`);
});

test.each([
  ["**`code`**", b.strong(b.code("code"))],
  ["*`code`*", b.em(b.code("code"))],
  [
    "[`code`](https://example.test)",
    b.link({ href: "https://example.test" }, b.code("code")),
  ],
  ["***`code`***", b.strong(b.em(b.code("code")))],
  [
    "[**`code`**](https://example.test)",
    b.link({ href: "https://example.test" }, b.strong(b.code("code"))),
  ],
  ["**a `code` part**", b.strong("a ", b.code("code"), " part")],
])("inline code with other marks %s", (markdown, marked) => {
  const node = b.doc(b.p(marked));

  expect(pmu.parse(markdown)).toEqualProseMirrorNode(node);
  expect(pmu.serialize(node)).toBe(`${markdown}\n`);
});

test.each([
  [
    "[a][x] and [b][x]\n\n[x]: https://example.test",
    b.p(
      b.link({ href: "https://example.test" }, "a"),
      " and ",
      b.link({ href: "https://example.test" }, "b"),
    ),
    "[a](https://example.test) and [b](https://example.test)\n",
  ],
  [
    "![a][x] ![b][x]\n\n[x]: https://example.test",
    b.p(
      b.img({ alt: "a", src: "https://example.test" }),
      " ",
      b.img({ alt: "b", src: "https://example.test" }),
    ),
    "![a](https://example.test) ![b](https://example.test)\n",
  ],
  [
    "[a][x][b][y]\n\n[x]: https://x.test\n[y]: https://y.test",
    b.p(
      b.link({ href: "https://x.test" }, "a"),
      b.link({ href: "https://y.test" }, "b"),
    ),
    "[a](https://x.test)[b](https://y.test)\n",
  ],
  [
    "[a][x][b][y]\n\n[x]: /u\n[y]: /u",
    b.p(b.link({ href: "/u" }, "ab")),
    "[ab](/u)\n",
  ],
  [
    '[a](/u "Title")[b][x]\n\n[x]: /u "Title"',
    b.p(b.link({ href: "/u", title: "Title" }, "ab")),
    '[ab](/u "Title")\n',
  ],
  [
    '[a][x][b][y]\n\n[x]: /u "First"\n[y]: /u "Second"',
    b.p(
      b.link({ href: "/u", title: "First" }, "a"),
      b.link({ href: "/u", title: "Second" }, "b"),
    ),
    '[a](/u "First")[b](/u "Second")\n',
  ],
])("references %s", (markdown, block, serialized) => {
  const parsed = pmu.parse(markdown);

  expect(parsed).toEqualProseMirrorNode(b.doc(block));
  expect(pmu.serialize(parsed)).toBe(serialized);
  expect(pmu.parse(serialized)).toEqualProseMirrorNode(parsed);
});

test.each([
  [
    "<https://example.test>",
    b.p(b.link({ href: "https://example.test" }, "https://example.test")),
    "<https://example.test>\n",
  ],
  [
    "<foo@bar.example.com>",
    b.p(b.link({ href: "mailto:foo@bar.example.com" }, "foo@bar.example.com")),
    "<foo@bar.example.com>\n",
  ],
  [
    "<mailto:foo@bar.example.com>",
    b.p(
      b.link(
        { href: "mailto:foo@bar.example.com" },
        "mailto:foo@bar.example.com",
      ),
    ),
    "<mailto:foo@bar.example.com>\n",
  ],
  [
    "Visit <https://example.test/a?b=c> or <foo@bar.example.com>.",
    b.p(
      "Visit ",
      b.link(
        { href: "https://example.test/a?b=c" },
        "https://example.test/a?b=c",
      ),
      " or ",
      b.link({ href: "mailto:foo@bar.example.com" }, "foo@bar.example.com"),
      ".",
    ),
    "Visit <https://example.test/a?b=c> or <foo@bar.example.com>.\n",
  ],
  [
    "[https://example.test](https://example.test)",
    b.p(b.link({ href: "https://example.test" }, "https://example.test")),
    "<https://example.test>\n",
  ],
  [
    '[https://example.test](https://example.test "Title")',
    b.p(
      b.link(
        { href: "https://example.test", title: "Title" },
        "https://example.test",
      ),
    ),
    '[https://example.test](https://example.test "Title")\n',
  ],
  [
    "[example.test](https://example.test)",
    b.p(b.link({ href: "https://example.test" }, "example.test")),
    "[example.test](https://example.test)\n",
  ],
  [
    "**<https://example.test>**",
    b.p(
      b.link(
        { href: "https://example.test" },
        b.strong("https://example.test"),
      ),
    ),
    "[**https://example.test**](https://example.test)\n",
  ],
  [
    "https://example.test",
    b.p("https://example.test"),
    "https://example.test\n",
  ],
  ["foo@bar.example.com", b.p("foo@bar.example.com"), "foo@bar.example.com\n"],
])("autolink %s", (markdown, block, serialized) => {
  const parsed = pmu.parse(markdown);

  expect(parsed).toEqualProseMirrorNode(b.doc(block));
  expect(pmu.serialize(parsed)).toBe(serialized);
  expect(pmu.parse(serialized)).toEqualProseMirrorNode(parsed);
});

test.each([
  ["an unordered", "- a\n- b\n\n  [ref]: /url\n- d\n", "* a\n\n* b\n\n* d\n"],
  ["a last item in a", "- a\n- b\n\n  [ref]: /url\n", "* a\n\n* b\n"],
  [
    "an ordered",
    "1. a\n2. b\n\n   [ref]: /url\n3. d\n",
    "1. a\n\n2. b\n\n3. d\n",
  ],
  [
    "a nested",
    "- a\n  - b\n  - c\n\n    [ref]: /url\n- d\n",
    "* a\n  * b\n\n  * c\n* d\n",
  ],
])("%s list made loose only by a definition", (_, markdown, serialized) => {
  expect(pmu.serialize(pmu.parse(markdown))).toBe(serialized);
});

test.each([
  [
    "items separated by blank lines",
    "- a\n- b\n\n- c\n",
    b.ul({ spread: true }, b.li(b.p("a")), b.li(b.p("b")), b.li(b.p("c"))),
    "* a\n\n* b\n\n* c\n",
  ],
  [
    "blocks in an item separated by a blank line",
    "- a\n\n  b\n- c\n",
    b.ul({ spread: true }, b.li(b.p("a"), b.p("b")), b.li(b.p("c"))),
    "* a\n\n  b\n\n* c\n",
  ],
  [
    "a blank line in a nested list",
    "- a\n  - b\n\n  - c\n- d\n",
    b.ul(
      b.li(b.p("a"), b.ul({ spread: true }, b.li(b.p("b")), b.li(b.p("c")))),
      b.li(b.p("d")),
    ),
    "* a\n  * b\n\n  * c\n* d\n",
  ],
])("list loose because of %s", (_, markdown, list, serialized) => {
  const doc = b.doc(list);

  expect(pmu.parse(markdown)).toEqualProseMirrorNode(doc);
  expect(pmu.serialize(doc)).toBe(serialized);
});

test.each([
  [
    "a nested list followed by a paragraph",
    [b.p("foo"), b.ul(b.li(b.p("bar"))), b.p("baz")],
  ],
  [
    "a blockquote followed by a paragraph",
    [b.p("foo"), b.blockquote(b.p("q")), b.p("bar")],
  ],
  [
    "two blockquotes",
    [b.p("foo"), b.blockquote(b.p("q")), b.blockquote(b.p("r"))],
  ],
  ["a thematic break", [b.p("foo"), b.hr()]],
])("tight list item with %s", (_, content) => {
  const tight = b.doc(b.ul(b.li(...content)));
  const spread = b.doc(b.ul({ spread: true }, b.li(...content)));

  expect(pmu.parse(pmu.serialize(tight))).toEqualProseMirrorNode(spread);
});

test("ProseMirror -> unist conversion", () => {
  expect(pmu.serialize(serializedDoc)).toBe(
    "> Inside a blockquote\n" +
      "\n" +
      "Paragraph with a\\\n" +
      "hard break\n" +
      "\n" +
      "```\nCode\n```\n" +
      "\n" +
      "# Hello\n" +
      "\n" +
      "---\n" +
      "\n" +
      "![Awesome image](https://example.test)\n" +
      "\n" +
      "1. Ordered list\n" +
      "\n" +
      "* Unordered list\n" +
      "\n" +
      "A text with a **bold part**, some `inline code`, a bit *that is italic*, one [link](https://example.test).\n",
  );
});

test.each([
  ["```js{Enter}Hello", "```js\nHello\n```\n"],
  ["``` Hello", "```\nHello\n```\n"],
  ["```a*b*c Hello", "```a*b*c\nHello\n```\n"],
  ["```a**b**c Hello", "```a**b**c\nHello\n```\n"],
  ["```foo_bar_baz Hello", "```foo_bar_baz\nHello\n```\n"],
  ["```a*b*{Enter}Hello", "```a*b*\nHello\n```\n"],
  ["```a**b**{Enter}Hello", "```a**b**\nHello\n```\n"],
  ["```a_b_{Enter}Hello", "```a_b_\nHello\n```\n"],
  ["~~~a`b`{Enter}Hello", "```a&#x60;b&#x60;\nHello\n```\n"],
])("typing %j creates a code block", (input, markdown) => {
  const editor = renderProseMirror(pmu.parse(""), {
    editorProps: { plugins: pmu.plugins() },
  });

  editor.type(input);

  expect(pmu.serialize(editor.doc)).toBe(markdown);
});

test.each([
  [
    "a tight list",
    b.ul(b.li(b.p(), b.p("b")), b.li(b.p("z"))),
    "* b\n* z\n",
    b.ul(b.li(b.p("b")), b.li(b.p("z"))),
  ],
  [
    "a loose list",
    b.ul({ spread: true }, b.li(b.p(), b.ul(b.li(b.p("n")))), b.li(b.p("z"))),
    "* * n\n\n* z\n",
    b.ul({ spread: true }, b.li(b.ul(b.li(b.p("n")))), b.li(b.p("z"))),
  ],
])(
  "an item starting with an empty paragraph in %s keeps its content",
  (_, list, markdown, parsed) => {
    const doc = b.doc(list);

    expect(pmu.serialize(doc)).toBe(markdown);
    expect(pmu.parse(markdown)).toEqualProseMirrorNode(b.doc(parsed));
  },
);

test.each([
  [
    "bullet lists",
    [b.ul(b.li(b.p("a"))), b.p(), b.ul(b.li(b.p("b")))],
    [b.ul(b.li(b.p("a"))), b.ul(b.li(b.p("b")))],
    "> * a\n>\n> - b\n",
  ],
  [
    "ordered lists",
    [b.ol(b.li(b.p("a"))), b.p(), b.ol(b.li(b.p("b")))],
    [b.ol(b.li(b.p("a"))), b.ol(b.li(b.p("b")))],
    "> 1. a\n>\n> 1) b\n",
  ],
  [
    "three bullet lists",
    [
      b.ul(b.li(b.p("a"))),
      b.p(),
      b.p(),
      b.ul(b.li(b.p("b"))),
      b.p(),
      b.ul(b.li(b.p("c"))),
    ],
    [b.ul(b.li(b.p("a"))), b.ul(b.li(b.p("b"))), b.ul(b.li(b.p("c")))],
    "> * a\n>\n> - b\n>\n> * c\n",
  ],
])(
  "keeps %s separated by empty paragraphs apart on a round trip",
  (_name, blocks, expected, markdown) => {
    expect(pmu.parse(pmu.serialize(b.doc(...blocks)))).toEqualProseMirrorNode(
      b.doc(...expected),
    );
    expect(pmu.serialize(b.doc(b.blockquote(...blocks)))).toBe(markdown);
  },
);

test("keeps empty paragraphs that aren't between two lists", () => {
  const blocks = [b.ul(b.li(b.p("a"))), b.p(), b.p("b"), b.p(), b.p("c")];

  expect(pmu.serialize(b.doc(...blocks))).toBe("* a\n\n\n\nb\n\n\n\nc\n");
  expect(pmu.serialize(b.doc(b.blockquote(...blocks)))).toBe(
    "> * a\n>\n>\n>\n> b\n>\n>\n>\n> c\n",
  );
});

test("`Mod-k` edits an autolink's URL, keeping its text", () => {
  const editor = renderProseMirror(pmu.parse("see <https://a.test> now\n"), {
    editorProps: { plugins: pmu.plugins() },
  });
  editor.setSelection(8);
  editor.type("{Mod-k}");
  typeInField(document.activeElement as HTMLInputElement, "https://b.test");

  expect(pmu.serialize(editor.doc)).toBe(
    "see [https://a.test](https://b.test) now\n",
  );
});

test.each([
  ["a ![alt](i.png) b\n", 3],
  ["* a ![alt](i.png) b\n", 5],
  ["[![alt](i.png)](https://a.test)\n", 1],
  ["\\*a\\*![alt](i.png) b\n", 4],
  ["\\*\\*a\\*\\*![alt](i.png) b\n", 6],
  ["\\`\\`\\`js![alt](i.png)\n", 6],
  ["\\~~~js![alt](i.png)\n", 6],
  ["\\---![alt](i.png)\n", 4],
])("`Enter` on the image in %j edits it", (markdown, pos) => {
  const editor = renderProseMirror(pmu.parse(markdown), {
    editorProps: { plugins: pmu.plugins() },
  });
  const field = enterImageUrl(editor, pos, "b.png");

  expect(field?.closest(".prosemirror-remark-image-editor")).not.toBeNull();
  expect(pmu.serialize(editor.doc)).toBe(markdown.replace("i.png", "b.png"));
});

test.each([
  ["link", { link: { editor: false } }, openLinkEditor],
  ["image", { image: { editor: false } }, openImageEditor],
])("passes the %s options to the extension", (_, options, command) => {
  const configured = new ProseMirrorUnified([new MarkdownExtension(options)]);
  const configuredDoc = configured.parse("a b");
  const state = EditorState.create({
    doc: configuredDoc,
    plugins: configured.plugins(),
    selection: TextSelection.create(configuredDoc, 2),
  });

  expect(command()(state)).toBe(false);
});

test("passes linkOnPaste to LinkExtension", () => {
  expect(
    new ProseMirrorUnified([
      new MarkdownExtension({ link: { linkOnPaste: false } }),
    ]).plugins(),
  ).toHaveLength(pmu.plugins().length - 1);
});

test("passes the texts to the extensions", () => {
  const configured = new ProseMirrorUnified([
    new MarkdownExtension({
      texts: {
        codeBlockLanguage: "Jazyk:",
        imageEditor: "Obrázek",
        linkEditor: "Odkaz",
      },
    }),
  ]);
  const editor = renderProseMirror(
    configured.parse("[a](https://a.test)\n\n```\nb\n```\n"),
    {
      editorProps: {
        nodeViews: configured.nodeViews(),
        plugins: configured.plugins(),
      },
    },
  );
  const popovers = [
    ...(editor.element("pre").closest(".ProseMirror")?.parentElement
      ?.children ?? []),
  ]
    .filter((element) => element.getAttribute("role") === "group")
    .map((popover) => popover.getAttribute("aria-label"));

  expect(
    editor.element(".prosemirror-remark-code-block-language-label").textContent,
  ).toBe("Jazyk:");
  expect(popovers).toStrictEqual(["Obrázek", "Odkaz"]);
});

test.each([
  ["***a*** b", b.p(b.em(b.strong("a")), " b")],
  ["**a *b*** c", b.p(b.strong("a ", b.em("b")), " c")],
  ["*a **b*** c", b.p(b.em("a ", b.strong("b")), " c")],
  ["*a **b** c* d", b.p(b.em("a ", b.strong("b"), " c"), " d")],
  ["*a *b** c", b.p(b.em("a b"), " c")],
  ["*a **b* c", b.p("*a *", b.em("b"), " c")],
  ["*a***b", b.p(b.em("a"), "**b")],
  ["*a**b* c", b.p(b.em("a**b"), " c")],
  ["**a *b** c", b.p("*", b.em("a b"), " c")],
  ["**a**b", b.p(b.strong("a"), "b")],
  ["*a.*b", b.p("*a.*b")],
  ["*a.*, b", b.p(b.em("a."), ", b")],
  ["a*.b.* c", b.p("a*.b.* c")],
  ["__a__b__ c", b.p(b.strong("a__b"), " c")],
  ["*`a`*b", b.p("*", b.code("a"), "*b")],
  ["*`a*`* b", b.p(b.em(b.code("a*")), " b")],
])("typing %j gives the same emphasis as CommonMark", (markdown, block) => {
  const node = b.doc(block);
  const editor = renderProseMirror(b.doc(b.p()), {
    editorProps: { plugins: pmu.plugins() },
  });
  editor.type(markdown);

  expect(pmu.parse(markdown)).toEqualProseMirrorNode(node);
  expect(editor.doc).toEqualProseMirrorNode(node);
});
