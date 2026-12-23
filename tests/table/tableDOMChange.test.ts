import type {
  DOMOutputSpec,
  NodeSpec,
  Node as ProseMirrorNode,
  Schema,
} from "prosemirror-model";
import type { Node as UnistNode } from "unist";

import { EditorState, Plugin, TextSelection } from "prosemirror-state";
import { NodeExtension, ProseMirrorUnified } from "prosemirror-unified";
import { EditorView } from "prosemirror-view";
import { expect, test } from "vitest";
import { type ProseMirrorEditor, renderProseMirror } from "vitest-prosemirror";

import { GFMExtension } from "../../src/GFMExtension";
import { innermostView } from "../../src/table/tableDOMChange";
import { type BuiltNode, createBuilders } from "../utils/fixture";
import { pressKey } from "../utils/node-view";

class MentionExtension extends NodeExtension<UnistNode> {
  public override proseMirrorNodeName(): string {
    return "mention";
  }

  public override proseMirrorNodeSpec(): NodeSpec {
    return {
      content: "text*",
      group: "inline table_inline",
      inline: true,
      parseDOM: [{ tag: "span.mention" }],
      toDOM: (): DOMOutputSpec => ["span", { class: "mention" }, 0],
    };
  }

  public override proseMirrorNodeToUnistNodes(): Array<UnistNode> {
    return [];
  }

  public override unistNodeName(): string {
    return "mention";
  }

  public override unistNodeToProseMirrorNodes(
    _node: UnistNode,
    proseMirrorSchema: Schema<string, string>,
  ): Array<ProseMirrorNode> {
    return [proseMirrorSchema.nodes[this.proseMirrorNodeName()].create()];
  }
}

const pmu = new ProseMirrorUnified([
  new GFMExtension({ image: { editor: false } }),
]);
const b = createBuilders(pmu.schema());

const buildDoc = (...blocks: Array<BuiltNode>): ProseMirrorNode =>
  b.doc(...blocks) as unknown as ProseMirrorNode;

const doc = buildDoc(
  b.p("before"),
  b.table(b.thr(b.th("a1"), b.th("a2")), b.tr(b.td("b one"), b.td("b two"))),
  b.p("after"),
);
const startOfB2 = 28;
const inB1 = 23;

type Change = (cells: Array<HTMLElement>, root: HTMLElement) => void;

interface Changed {
  editor: ProseMirrorEditor;
  view: EditorView;
}

interface ChangeOptions {
  anchor?: number;
  composing?: boolean;
  source?: ProseMirrorNode;
  unified?: ProseMirrorUnified;
}

function cellTexts(view: EditorView): Array<Array<string>> {
  return Array.from(view.dom.querySelectorAll("tr")).map((row) =>
    Array.from(row.children).map((cell) => cell.textContent),
  );
}

async function changeDOM(
  head: number,
  change: Change,
  {
    anchor = head,
    composing = false,
    source = doc,
    unified = pmu,
  }: ChangeOptions = {},
): Promise<Changed> {
  let view: EditorView | undefined;
  const editor = renderProseMirror(source, {
    editorProps: {
      plugins: [
        ...unified.plugins(),
        new Plugin({
          view: (editorView): Record<string, never> => {
            view = editorView;
            return {};
          },
        }),
      ],
    },
  });
  if (view === undefined) {
    throw new Error("The editor wasn't mounted");
  }
  view.focus();
  editor.setSelection(TextSelection.create(editor.doc, anchor, head));
  if (composing) {
    view.dom.dispatchEvent(
      new CompositionEvent("compositionstart", { bubbles: true }),
    );
  }
  change(Array.from(view.dom.querySelectorAll("th, td")), view.dom);
  await wait(0);
  if (composing) {
    view.dom.dispatchEvent(
      new CompositionEvent("compositionend", { bubbles: true }),
    );
    await wait(50);
  }
  return { editor, view };
}

function setText(cell: HTMLElement, text: string): void {
  cell.replaceChildren(text);
}

async function wait(ms: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

const crossingChanges: Array<[string, number, Change]> = [
  [
    "merges two cells at the caret",
    startOfB2,
    (cells): void => {
      cells[2].append(...Array.from(cells[3].childNodes));
      cells[3].remove();
    },
  ],
  [
    "merges two cells away from the caret",
    inB1,
    (cells): void => {
      cells[2].append(...Array.from(cells[3].childNodes));
      cells[3].remove();
    },
  ],
  [
    "merges two cells and deletes a word",
    startOfB2,
    (cells): void => {
      setText(cells[2], "b b two");
      cells[3].remove();
    },
  ],
  [
    "deletes text in two cells",
    startOfB2,
    (cells): void => {
      setText(cells[2], "b ");
      setText(cells[3], "two");
    },
  ],
  [
    "replaces text in two cells",
    startOfB2,
    (cells): void => {
      setText(cells[2], "b XX");
      setText(cells[3], "YY two");
    },
  ],
  [
    "splits a cell",
    inB1,
    (cells): void => {
      const cell = document.createElement("td");
      cell.append("one");
      setText(cells[2], "b ");
      cells[2].after(cell);
    },
  ],
  [
    "deletes text in two rows",
    startOfB2 - 7,
    (cells): void => {
      setText(cells[1], "a");
      setText(cells[2], " one");
    },
  ],
  [
    "deletes text before a table and in its first cell",
    11,
    (cells, root): void => {
      root.firstElementChild?.replaceChildren("befor");
      setText(cells[0], "1");
    },
  ],
  [
    "deletes text in the last cell and after a table",
    33,
    (cells, root): void => {
      setText(cells[3], "b tw");
      root.lastElementChild?.replaceChildren("fter");
    },
  ],
];

test.each(crossingChanges)(
  "ignores a DOM change that %s",
  async (_, caret, change) => {
    expect.assertions(2);

    const { editor, view } = await changeDOM(caret, change);

    expect(editor.doc).toEqualProseMirrorNode(doc);
    expect(cellTexts(view)).toStrictEqual([
      ["a1", "a2"],
      ["b one", "b two"],
    ]);
  },
);

test.each(
  crossingChanges.filter(([name]) =>
    ["merges two cells at the caret", "splits a cell"].includes(name),
  ),
)(
  "ignores a DOM change during a composition that %s",
  async (_, caret, change) => {
    expect.assertions(2);

    const { editor, view } = await changeDOM(caret, change, {
      composing: true,
    });

    expect(editor.doc).toEqualProseMirrorNode(doc);
    expect(cellTexts(view)).toStrictEqual([
      ["a1", "a2"],
      ["b one", "b two"],
    ]);
  },
);

test.each([false, true])(
  "applies a DOM change within one cell (composing: %s)",
  async (composing) => {
    expect.assertions(1);

    const { editor } = await changeDOM(
      inB1,
      (cells): void => {
        setText(cells[2], "b xone");
      },
      { composing },
    );

    expect(editor.doc).toEqualProseMirrorNode(
      buildDoc(
        b.p("before"),
        b.table(
          b.thr(b.th("a1"), b.th("a2")),
          b.tr(b.td("b xone"), b.td("b two")),
        ),
        b.p("after"),
      ),
    );
  },
);

test("applies a DOM change that empties one cell", async () => {
  expect.assertions(1);

  const { editor } = await changeDOM(26, (cells): void => {
    cells[2].replaceChildren();
  });

  expect(editor.doc).toEqualProseMirrorNode(
    buildDoc(
      b.p("before"),
      b.table(b.thr(b.th("a1"), b.th("a2")), b.tr(b.td(), b.td("b two"))),
      b.p("after"),
    ),
  );
});

test("applies a DOM change outside a table", async () => {
  expect.assertions(1);

  const { editor } = await changeDOM(7, (_, root): void => {
    root.firstElementChild?.replaceChildren("befor");
  });

  expect(editor.doc).toEqualProseMirrorNode(
    buildDoc(
      b.p("befor"),
      b.table(
        b.thr(b.th("a1"), b.th("a2")),
        b.tr(b.td("b one"), b.td("b two")),
      ),
      b.p("after"),
    ),
  );
});

test("applies a DOM change that deletes a whole table", async () => {
  expect.assertions(1);

  const { editor } = await changeDOM(7, (_, root): void => {
    root.querySelector("table")?.remove();
    root.firstElementChild?.replaceChildren("before");
  });

  expect(editor.doc).toEqualProseMirrorNode(
    buildDoc(b.p("before"), b.p("after")),
  );
});

test.each([0, 1])(
  "applies a DOM change that deletes one of two adjacent tables (%i)",
  async (index) => {
    expect.assertions(1);

    const tables = [
      b.table(b.thr(b.th("a1"))),
      b.table(b.thr(b.th("c1"))),
    ] as const;
    const { editor } = await changeDOM(
      2,
      (_, root): void => {
        root.querySelectorAll("table")[index].remove();
      },
      { source: buildDoc(b.p("x"), ...tables, b.p("y")) },
    );

    expect(editor.doc).toEqualProseMirrorNode(
      buildDoc(b.p("x"), tables[1 - index], b.p("y")),
    );
  },
);

test("empties a cell that a DOM change replaces with a line break", async () => {
  expect.assertions(1);

  const { editor } = await changeDOM(11, (cells): void => {
    cells[2].replaceWith(document.createElement("br"));
  });

  expect(editor.doc).toEqualProseMirrorNode(
    buildDoc(
      b.p("before"),
      b.table(b.thr(b.th("a1"), b.th("a2")), b.tr(b.td(), b.td("b two"))),
      b.p("after"),
    ),
  );
});

test("deletes the last character of a cell that a DOM change replaces with a line break", async () => {
  expect.assertions(1);

  const { editor } = await changeDOM(
    22,
    (cells): void => {
      cells[2].replaceWith(document.createElement("br"));
    },
    {
      source: buildDoc(
        b.p("before"),
        b.table(b.thr(b.th("a1"), b.th("a2")), b.tr(b.td("x"), b.td("y"))),
        b.p("after"),
      ),
    },
  );

  expect(editor.doc).toEqualProseMirrorNode(
    buildDoc(
      b.p("before"),
      b.table(b.thr(b.th("a1"), b.th("a2")), b.tr(b.td(), b.td("y"))),
      b.p("after"),
    ),
  );
});

test("handles a key pressed right after an ignored DOM change", async () => {
  expect.assertions(2);

  const { editor } = await changeDOM(inB1, (cells, root): void => {
    cells[2].append(...Array.from(cells[3].childNodes));
    cells[3].remove();
    pressKey(root, "Tab");
  });

  expect(editor.doc).toEqualProseMirrorNode(doc);
  expect(editor.state.selection.toJSON()).toStrictEqual(
    TextSelection.create(doc, 28, 33).toJSON(),
  );
});

test("keeps a selection when ignoring a DOM change that rewrites it", async () => {
  expect.assertions(2);

  const { editor } = await changeDOM(
    26,
    (cells): void => {
      const text = cells[2].firstChild as Text;
      const { data } = text;
      text.data = data;
      cells[2].append(...Array.from(cells[3].childNodes));
      cells[3].remove();
    },
    { anchor: 23 },
  );

  expect(editor.doc).toEqualProseMirrorNode(doc);
  expect(editor.state.doc.textBetween(23, 26)).toBe("one");
});

test("applies a DOM change in an inline node with content in a cell", async () => {
  expect.assertions(1);

  const unified = new ProseMirrorUnified([
    new GFMExtension({ image: { editor: false } }),
    new MentionExtension(),
  ]);
  const schema = unified.schema();
  const mentionDoc = (name: string): ProseMirrorNode =>
    schema.node("doc", null, [
      schema.node("paragraph"),
      schema.node("table", null, [
        schema.node("table_header_row", null, [
          schema.node("table_header", null, [
            schema.node("mention", null, [schema.text(name)]),
          ]),
        ]),
      ]),
      schema.node("paragraph"),
    ]);
  const { editor } = await changeDOM(
    6,
    (_, root): void => {
      root.querySelector(".mention")?.replaceChildren("bobby");
    },
    { source: mentionDoc("bob"), unified },
  );

  expect(editor.doc).toEqualProseMirrorNode(mentionDoc("bobby"));
});

test("finds the innermost of nested editors", () => {
  expect.assertions(1);

  const state = EditorState.create({ doc });
  const outer = new EditorView(document.body, { state });
  const inner = new EditorView(outer.dom, { state });

  expect(innermostView([outer, inner], inner.dom)).toBe(inner);

  inner.destroy();
  outer.destroy();
});
