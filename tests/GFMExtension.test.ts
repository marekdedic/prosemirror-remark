import { EditorState, TextSelection } from "prosemirror-state";
import { ProseMirrorUnified } from "prosemirror-unified";
import { expect, test } from "vitest";
import { renderProseMirror } from "vitest-prosemirror";

import { GFMExtension } from "../src/GFMExtension";
import { openImageEditor } from "../src/image/ImageExtension";
import { openLinkEditor } from "../src/link/LinkExtension";
import { setListSpread } from "../src/list/ListItemExtension";
import { isLoosenessForced } from "../src/list/listSpread";
import { openTableEditor } from "../src/table/TableExtension";
import { type BuiltNode, createBuilders } from "./utils/fixture";
import { enterImageUrl, typeInField } from "./utils/node-view";
import { posOfNode } from "./utils/position";

const pmu = new ProseMirrorUnified([new GFMExtension()]);
const b = createBuilders(pmu.schema());

const doc = b.doc(
  b.blockquote(b.p("Inside a blockquote")),
  b.p("Paragraph with a", b.br(), "hard break"),
  b.code_block("Code"),
  b.heading("Hello"),
  b.hr(),
  b.p(b.img({ alt: "Awesome image", src: "https://example.test" })),
  b.p(b.img({ alt: "Image 2", src: "https://img2.test" })),
  b.ol(b.li(b.p("Ordered list"))),
  b.ul(b.li(b.p("Unordered list")), b.taskListItem(b.p("Task list"))),
  b.p(
    "A text with a ",
    b.strong("bold part"),
    ", some ",
    b.code("inline code"),
    ", a bit ",
    b.em("that is italic"),
    ", one that is ",
    b.strikethrough("striked through"),
    ", one ",
    b.link({ href: "https://example.test" }, "link"),
    ", one simple link to ",
    b.link({ href: "http://www.github.com" }, "www.github.com"),
    " and another ",
    b.link({ href: "https://link2.test" }, "type of link"),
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
        "- [ ] Task list\n" +
        "\n" +
        "A text with a **bold part**, some `inline code`, a bit *that is italic*, one that is ~striked through~, one [link](https://example.test), one simple link to www.github.com and another [type of link][link2].\n" +
        "\n" +
        "[link2]: https://link2.test",
    ),
  ).toEqualProseMirrorNode(doc);
});

test("ProseMirror -> unist conversion", () => {
  expect(pmu.serialize(doc)).toBe(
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
      "![Image 2](https://img2.test)\n" +
      "\n" +
      "1. Ordered list\n" +
      "\n" +
      "* Unordered list\n" +
      "* [ ] Task list\n" +
      "\n" +
      "A text with a **bold part**, some `inline code`, a bit *that is italic*, one that is ~~striked through~~, one [link](https://example.test), one simple link to [www.github.com](http://www.github.com) and another [type of link](https://link2.test).\n",
  );
});

test.each([
  [
    "[a ~~striked~~ part](https://example.test)",
    b.link(
      { href: "https://example.test" },
      "a ",
      b.strikethrough("striked"),
      " part",
    ),
  ],
  [
    "~~a [link](https://example.test) part~~",
    b.strikethrough(
      "a ",
      b.link({ href: "https://example.test" }, "link"),
      " part",
    ),
  ],
  ["~~a *nested* part~~", b.strikethrough("a ", b.em("nested"), " part")],
])("mark spanning several nodes %s", (markdown, marked) => {
  const node = b.doc(b.p(marked));

  expect(pmu.parse(markdown)).toEqualProseMirrorNode(node);
  expect(pmu.serialize(node)).toBe(`${markdown}\n`);
});

test.each([
  ["~~`code`~~", b.strikethrough(b.code("code"))],
  ["**~~`code`~~**", b.strong(b.strikethrough(b.code("code")))],
])("inline code with other marks %s", (markdown, marked) => {
  const node = b.doc(b.p(marked));

  expect(pmu.parse(markdown)).toEqualProseMirrorNode(node);
  expect(pmu.serialize(node)).toBe(`${markdown}\n`);
});

test.each([
  [
    "only task items",
    "- [ ] a\n- [x] b\n\n  [ref]: /url\n- [ ] d\n",
    "* [ ] a\n\n* [x] b\n\n* [ ] d\n",
  ],
  [
    "a task item among regular items",
    "- a\n- [x] b\n\n  [ref]: /url\n- d\n",
    "* a\n\n* [x] b\n\n* d\n",
  ],
])(
  "task list with %s made loose only by a definition",
  (_, markdown, serialized) => {
    expect(pmu.serialize(pmu.parse(markdown))).toBe(serialized);
  },
);

test.each([
  ["an empty unchecked task item", b.ul(b.taskListItem(b.p()))],
  [
    "an empty checked task item",
    b.ul(b.taskListItem({ checked: true }, b.p())),
  ],
  [
    "an empty task item with a nested list",
    b.ul(b.taskListItem(b.p(), b.ul(b.li(b.p("a"))))),
  ],
  [
    "an empty task item followed by a paragraph",
    b.ul({ spread: true }, b.taskListItem(b.p(), b.p("a"))),
  ],
  ["a task item with a bold space", b.ul(b.taskListItem(b.p(b.strong(" "))))],
])("%s round-trips", (_, built) => {
  const node = b.doc(built);

  expect(pmu.parse(pmu.serialize(node))).toEqualProseMirrorNode(node);
});

test("an encoded space after a definition is an empty task item", () => {
  expect(pmu.parse("- [ref]: /url\n  [ ] &#x20;\n")).toEqualProseMirrorNode(
    b.doc(b.ul(b.taskListItem(b.p()))),
  );
});

test.each([
  ["~~~a~b~c Hello", "```a~b~c\nHello\n```\n"],
  ["~~~a`b`c Hello", "```a&#x60;b&#x60;c\nHello\n```\n"],
  ["~~~a~~b~~c Hello", "```a~~b~~c\nHello\n```\n"],
  ["~~~a~b~{Enter}Hello", "```a~b~\nHello\n```\n"],
  ["~~~a~~b~~{Enter}Hello", "```a~~b~~\nHello\n```\n"],
  ["~~~a`b`{Enter}Hello", "```a&#x60;b&#x60;\nHello\n```\n"],
])("typing %j creates a code block", (input, markdown) => {
  const editor = renderProseMirror(pmu.parse(""), {
    editorProps: { plugins: pmu.plugins() },
  });

  editor.type(input);

  expect(pmu.serialize(editor.doc)).toBe(markdown);
});

type ListItemWith = (first: BuiltNode, second: BuiltNode) => BuiltNode;

const listItems: Array<[string, ListItemWith]> = [
  ["a list item", (first, second): BuiltNode => b.li(first, second)],
  [
    "a list item starting with an empty paragraph",
    (first, second): BuiltNode => b.li(b.p(), first, second),
  ],
  [
    "a list item with an empty paragraph between them",
    (first, second): BuiltNode => b.li(first, b.p(), second),
  ],
  [
    "a list item ending in an empty paragraph",
    (first, second): BuiltNode => b.li(first, second, b.p()),
  ],
  [
    "a task list item",
    (first, second): BuiltNode => b.taskListItem(b.p("t"), first, second),
  ],
];

const listBlocks: Array<[string, BuiltNode]> = [
  ["a paragraph", b.p("x")],
  ["a heading", b.heading("h")],
  ["a multi-line heading", b.heading("h", b.br(), "i")],
  ["a code block", b.code_block("c")],
  ["a horizontal rule", b.hr()],
  ["a blockquote", b.blockquote(b.p("q"))],
  ["a blockquote ending in a code block", b.blockquote(b.code_block("c"))],
  ["a blockquote ending in a list", b.blockquote(b.ul(b.li(b.p("n"))))],
  ["a bullet list", b.ul(b.li(b.p("n")))],
  ["a bullet list ending in a code block", b.ul(b.li(b.code_block("c")))],
  ["a bullet list ending in an empty item", b.ul(b.li(b.p("n")), b.li(b.p()))],
  ["a bullet list ending in an empty task item", b.ul(b.taskListItem(b.p()))],
  ["a table", b.table(b.thr(b.th("t")))],
  [
    "a blockquote ending in a table",
    b.blockquote(b.table(b.thr(b.th("t")), b.tr(b.td("u")))),
  ],
  [
    "a bullet list ending in a table",
    b.ul(b.li(b.blockquote(b.table(b.thr(b.th("t")))))),
  ],
  ["an ordered list", b.ol(b.li(b.p("n")))],
  ["an ordered list starting at 3", b.ol({ start: 3 }, b.li(b.p("n")))],
];

const headerTables: Array<[string, BuiltNode]> = [
  ["a table with a `-` header", b.table(b.thr(b.th("-")))],
  ["a table with a `:--:` header", b.table(b.thr(b.th(":--:")), b.tr(b.td()))],
  ["a table with a bold `-` header", b.table(b.thr(b.th(b.strong("-"))))],
  ["a table with a `-` in its header", b.table(b.thr(b.th("-"), b.th("t")))],
  ["a table with an empty header", b.table(b.thr(b.th()))],
];

const paragraph: [string, BuiltNode] = ["a paragraph", b.p("x")];

const blockPairs = [
  ...listBlocks.flatMap((first) =>
    listBlocks.map((second) => [first, second] as const),
  ),
  ...headerTables.map((table) => [paragraph, table] as const),
];

const itemPairs = [
  paragraph,
  ["a heading", b.heading("h")] as const,
  ["a multi-line heading", b.heading("h", b.br(), "i")] as const,
  ["a horizontal rule", b.hr()] as const,
].map((second) => [paragraph, second] as const);

test.each(
  listItems.flatMap(([itemName, item], index) =>
    (index === 0 ? blockPairs : itemPairs).map(
      ([[firstName, first], [secondName, second]]) =>
        [firstName, secondName, itemName, item(first, second)] as const,
    ),
  ),
)(
  "%s followed by %s in %s can't be tight exactly when it's read back loose",
  (_first, _second, _item, item) => {
    const list = b.doc(b.ul(item, b.li(b.p("z"))));
    const state = EditorState.create({
      doc: list,
      selection: TextSelection.create(list, list.content.size - 3),
    });
    const loose = pmu.parse(pmu.serialize(list)).firstChild?.attrs[
      "spread"
    ] as boolean;

    expect(setListSpread(false)(state)).toBe(!loose);
  },
);

const [[, table]] = listBlocks.filter(([name]) => name === "a table");

const headings: Array<[string, BuiltNode, boolean]> = [
  ["a line break", b.heading("h", b.br(), "i"), true],
  ["a line ending", b.heading("h\ni"), true],
  ["a trailing line break", b.heading("h", b.br()), false],
  ["an image", b.heading("h", b.img({ src: "a.png" })), false],
  [
    "a line break between images without alt text",
    b.heading(b.img({ src: "a.png" }), b.br(), b.img({ src: "b.png" })),
    false,
  ],
  [
    "a line break between images with alt text",
    b.heading(
      b.img({ alt: "a", src: "a.png" }),
      b.br(),
      b.img({ alt: "b", src: "b.png" }),
    ),
    true,
  ],
  ["a line break at level 2", b.heading({ level: 2 }, "h", b.br(), "i"), true],
  ["a line break at level 3", b.heading({ level: 3 }, "h", b.br(), "i"), false],
];

test.each(
  [["a table", table] as const, paragraph].flatMap(([name, first]) =>
    headings.map(
      ([headingName, heading, loose]) =>
        [name, headingName, first, heading, loose] as const,
    ),
  ),
)(
  "%s followed by a heading with %s in a tight list is loose when it's read back loose",
  (_first, _heading, first, heading, loose) => {
    const list = b.doc(b.ul(b.li(first, heading), b.li(b.p("z"))));

    expect(isLoosenessForced(list.child(0))).toBe(loose);
    expect(pmu.parse(pmu.serialize(list)).child(0).attrs["spread"]).toBe(loose);
  },
);

const otherBlocks = [...listBlocks, ...headerTables].filter(
  ([name]) => name !== "a table",
);

test.each([
  ["a table followed by a table", b.li(table, table)] as const,
  ...otherBlocks.flatMap(([name, block]) => [
    [`a table followed by ${name}`, b.li(table, block)] as const,
    [`${name} followed by a table`, b.li(block, table)] as const,
  ]),
])("%s in a tight list keeps both blocks", (_, item) => {
  const list = b.doc(b.ul(item, b.li(b.p("z"))));

  expect(pmu.parse(pmu.serialize(list)).child(0).content.toString()).toBe(
    list.child(0).content.toString(),
  );
});

test.each([
  ["a task item", b.taskListItem(b.p("x"), b.table(b.thr(b.th("-"))))],
  [
    "a paragraph with pipes",
    b.li(b.p("x | y"), b.table(b.thr(b.th("-"), b.th("-:")))),
  ],
])("%s keeps its text before a table with a delimiter header", (_, item) => {
  const list = b.doc(b.ul(item));

  expect(isLoosenessForced(list.child(0))).toBe(true);
  expect(pmu.parse(pmu.serialize(list)).child(0).content.toString()).toBe(
    list.child(0).content.toString(),
  );
});

test("removing bold from a table header that then reads as a delimiter row makes the list loose", () => {
  const editor = renderProseMirror(
    pmu.parse("- x\n  | **---** |\n  | --- |\n\ny\n"),
    { editorProps: { plugins: pmu.plugins() } },
  );

  expect(editor.doc.child(0).attrs["spread"]).toBe(false);

  const from = posOfNode(editor.doc, "table_header") + 1;
  editor.setSelection({ anchor: from, head: from + 3 });
  editor.type("{Mod-b}");

  expect(editor.doc.child(0).attrs["spread"]).toBe(true);
  expect(pmu.serialize(editor.doc)).toBe("* x\n\n  | --- |\n  | --- |\n\ny\n");
});

test("`Mod-k` edits a bare URL's URL, keeping its text", () => {
  const editor = renderProseMirror(pmu.parse("see https://a.test now\n"), {
    editorProps: { plugins: pmu.plugins() },
  });
  editor.setSelection(8);
  editor.type("{Mod-k}");
  typeInField(document.activeElement as HTMLInputElement, "https://b.test");

  expect(pmu.serialize(editor.doc)).toBe(
    "see [https://a.test](https://b.test) now\n",
  );
});

test("typing in a bare URL changes its URL", () => {
  const editor = renderProseMirror(pmu.parse("see https://a.test now\n"), {
    editorProps: { plugins: pmu.plugins() },
  });
  editor.setSelection(17);
  editor.type("x");

  expect(pmu.serialize(editor.doc)).toBe("see <https://a.texst> now\n");
});

test("`Enter` on an image in a table cell edits it", () => {
  const editor = renderProseMirror(
    pmu.parse("| ![alt](i.png) |\n| --- |\n| b |\n"),
    { editorProps: { plugins: pmu.plugins() } },
  );
  enterImageUrl(editor, posOfNode(editor.doc, "image"), "b.png");

  expect(pmu.serialize(editor.doc)).toContain("![alt](b.png)");
});

test("`Enter` on an image in a task list item edits it", () => {
  const editor = renderProseMirror(pmu.parse("* [ ] a ![alt](i.png)\n"), {
    editorProps: { plugins: pmu.plugins() },
  });
  enterImageUrl(editor, 5, "b.png");

  expect(pmu.serialize(editor.doc)).toBe("* [ ] a ![alt](b.png)\n");
});

test.each([
  ["link", { link: { editor: false } }, openLinkEditor],
  ["image", { image: { editor: false } }, openImageEditor],
])("passes the %s options to the extension", (_, options, command) => {
  const configured = new ProseMirrorUnified([new GFMExtension(options)]);
  const configuredDoc = configured.parse("a b");
  const state = EditorState.create({
    doc: configuredDoc,
    plugins: configured.plugins(),
    selection: TextSelection.create(configuredDoc, 2),
  });

  expect(command()(state)).toBe(false);
});

test("passes the table options to TableExtension", () => {
  const configured = new ProseMirrorUnified([
    new GFMExtension({ table: { editor: false } }),
  ]);
  const configuredDoc = configured.parse("| a |\n| - |\n");
  const state = EditorState.create({
    doc: configuredDoc,
    plugins: configured.plugins(),
    selection: TextSelection.create(configuredDoc, 4),
  });

  expect(openTableEditor()(state.reconfigure({ plugins: pmu.plugins() }))).toBe(
    true,
  );
  expect(openTableEditor()(state)).toBe(false);
  expect(configured.plugins()).toHaveLength(pmu.plugins().length - 1);
});

test("passes linkOnPaste to LinkExtension", () => {
  expect(
    new ProseMirrorUnified([
      new GFMExtension({ link: { linkOnPaste: false } }),
    ]).plugins(),
  ).toHaveLength(pmu.plugins().length - 1);
});

test("passes the texts to the extensions", () => {
  const configured = new ProseMirrorUnified([
    new GFMExtension({
      texts: {
        codeBlockLanguage: "Jazyk:",
        imageEditor: "Obrázek",
        linkEditor: "Odkaz",
        tableEditor: "Tabulka",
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
  expect(popovers).toStrictEqual(["Tabulka", "Obrázek", "Odkaz"]);
});

test.each([
  ["https://a.test/b\\|c", "https://a.test/b\\|c"],
  ["www.a.test/b\\|c", "http://www.a.test/b\\|c"],
])("reads the escaped pipe of %s in a cell", (text, url) => {
  const cell = `[${text}](${url})`;
  const line = `| ${"-".repeat(cell.length)} |`;

  expect(pmu.serialize(pmu.parse(`| ${text} |\n| - |\n`))).toBe(
    `| ${cell} |\n${line}\n`,
  );
});

test.each([
  ["~a.~b", b.p("~a.~b")],
  ["a~.b~ c", b.p("a~.b~ c")],
  ["~~a ~b~~ c", b.p(b.strikethrough("a ~b"), " c")],
  ["~`a`~b", b.p("~", b.code("a"), "~b")],
])("typing %j gives the same strikethrough as GFM", (markdown, block) => {
  const node = b.doc(block);
  const editor = renderProseMirror(b.doc(b.p()), {
    editorProps: { plugins: pmu.plugins() },
  });
  editor.type(markdown);

  expect(pmu.parse(markdown)).toEqualProseMirrorNode(node);
  expect(editor.doc).toEqualProseMirrorNode(node);
});
