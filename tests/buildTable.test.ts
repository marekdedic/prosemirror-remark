import type { Html } from "mdast";

import {
  Fragment,
  type NodeSpec,
  type Node as ProseMirrorNode,
} from "prosemirror-model";
import { NodeExtension } from "prosemirror-unified";
import { describe, expect, test } from "vitest";

import { BoldExtension } from "../src/syntax-extensions/BoldExtension";
import { BreakExtension } from "../src/syntax-extensions/BreakExtension";
import { CodeBlockExtension } from "../src/syntax-extensions/CodeBlockExtension";
import { HorizontalRuleExtension } from "../src/syntax-extensions/HorizontalRuleExtension";
import { ImageExtension } from "../src/syntax-extensions/ImageExtension";
import { TableExtension } from "../src/syntax-extensions/TableExtension";
import { UnorderedListExtension } from "../src/syntax-extensions/UnorderedListExtension";
import { buildTable, toCellContent } from "../src/utils/buildTable";
import {
  type BuiltNode,
  createExtensionFixture,
  type TestBuilders,
} from "./utils/fixture";

class AppInlineExtension extends NodeExtension<Html> {
  private readonly name: string;
  private readonly spec: NodeSpec;

  public constructor(name: string, spec: NodeSpec) {
    super();
    this.name = name;
    this.spec = spec;
  }

  public override proseMirrorNodeName(): string {
    return this.name;
  }

  public override proseMirrorNodeSpec(): NodeSpec {
    return this.spec;
  }

  public override proseMirrorNodeToUnistNodes(): Array<Html> {
    return [];
  }

  public override unistNodeName(): "html" {
    return "html";
  }

  public override unistNodeToProseMirrorNodes(): Array<ProseMirrorNode> {
    return [];
  }
}

class MentionExtension extends AppInlineExtension {
  public constructor() {
    super("mention", { content: "text*", group: "inline", inline: true });
  }
}

class WidgetExtension extends AppInlineExtension {
  public constructor() {
    super("widget", { atom: true, group: "inline", inline: true });
  }
}

const fx = createExtensionFixture(new TableExtension(), [
  new BoldExtension(),
  new BreakExtension(),
  new CodeBlockExtension(),
  new HorizontalRuleExtension(),
  new ImageExtension(),
  new UnorderedListExtension(),
  new MentionExtension(),
  new WidgetExtension(),
]);
const { schema } = fx;

function appNode(name: string, text?: string): BuiltNode {
  return schema.nodes[name].create(
    null,
    text === undefined ? null : schema.text(text),
  );
}

describe("toCellContent", () => {
  const cases: Array<
    [
      string,
      (b: TestBuilders) => Array<BuiltNode>,
      (b: TestBuilders) => Array<BuiltNode>,
    ]
  > = [
    [
      "inline content",
      (b): Array<BuiltNode> => ["a", b.strong("b")],
      (b): Array<BuiltNode> => ["a", b.strong("b")],
    ],
    [
      "an image",
      (b): Array<BuiltNode> => [b.img({ src: "a" })],
      (b): Array<BuiltNode> => [b.img({ src: "a" })],
    ],
    [
      "paragraphs",
      (b): Array<BuiltNode> => [b.p("a"), b.p(), b.p("b")],
      (): Array<BuiltNode> => ["a b"],
    ],
    [
      "nested blocks",
      (b): Array<BuiltNode> => [
        b.ul(b.li(b.p("a"), b.ul(b.li(b.p("b")))), b.li(b.p("c"))),
      ],
      (): Array<BuiltNode> => ["a b c"],
    ],
    [
      "a code block",
      (b): Array<BuiltNode> => [b.code_block("a\nb\r\nc")],
      (): Array<BuiltNode> => ["a b c"],
    ],
    [
      "a leaf block",
      (b): Array<BuiltNode> => [b.p("a"), b.hr(), b.p("b")],
      (): Array<BuiltNode> => ["a b"],
    ],
    [
      "inline content before a block",
      (b): Array<BuiltNode> => ["a", b.p("b")],
      (): Array<BuiltNode> => ["a b"],
    ],
    [
      "a hard break",
      (b): Array<BuiltNode> => [b.strong("a", b.br(), "b")],
      (b): Array<BuiltNode> => [b.strong("a b")],
    ],
    [
      "hard breaks at the edges",
      (b): Array<BuiltNode> => [b.br(), "a", b.br(), b.br()],
      (): Array<BuiltNode> => ["a"],
    ],
    [
      "line endings in text",
      (): Array<BuiltNode> => ["a\nb"],
      (): Array<BuiltNode> => ["a b"],
    ],
    [
      "an inline node with text that isn't allowed in cells",
      (): Array<BuiltNode> => ["a ", appNode("mention", "b")],
      (): Array<BuiltNode> => ["a b"],
    ],
    [
      "an inline atom that isn't allowed in cells",
      (): Array<BuiltNode> => ["a", appNode("widget")],
      (): Array<BuiltNode> => ["a"],
    ],
    ["nothing", (): Array<BuiltNode> => [], (): Array<BuiltNode> => []],
  ];

  test.each(cases)("flattens %s", (_, source, target) => {
    const content = toCellContent(
      schema,
      Fragment.from(fx.resolveNodes(source(fx.b))),
    );

    expect(
      schema.nodes["table_cell"].create(null, content),
    ).toEqualProseMirrorNode(
      schema.nodes["table_cell"].create(null, fx.resolveNodes(target(fx.b))),
    );
  });
});

describe("buildTable", () => {
  const cell = (text: string): { content: Fragment } => ({
    content: Fragment.from(schema.text(text)),
  });

  test.each([
    [1, [["a"], ["c"], ["d"]]],
    [
      2,
      [
        ["a", "b"],
        ["c", ""],
        ["d", "e"],
      ],
    ],
    [
      3,
      [
        ["a", "b", ""],
        ["c", "", ""],
        ["d", "e", "f"],
      ],
    ],
  ])("pads and cuts rows to the width %i", (width, texts) => {
    const table = buildTable(
      schema,
      [
        [{ ...cell("a"), align: "center" }, cell("b")],
        [{ ...cell("c"), align: "left" }],
        [cell("d"), cell("e"), cell("f")],
      ],
      width,
    );

    table.check();

    expect(
      table.children.map((row) => row.children.map((node) => node.textContent)),
    ).toStrictEqual(texts);
    expect(table.child(0).child(0).attrs["align"]).toBe("center");
  });
});
