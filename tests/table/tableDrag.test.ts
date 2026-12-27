import { EditorState, TextSelection } from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";
import {
  type DirectEditorProps,
  EditorView,
  type NodeView,
} from "prosemirror-view";
import { afterEach, describe, expect, onTestFinished, test } from "vitest";

import { TableExtension } from "../../src/table/TableExtension";
import { TableHeaderExtension } from "../../src/table/TableHeaderExtension";
import { createExtensionFixture } from "../utils/fixture";
import { posOf } from "../utils/position";

const { b, pmu } = createExtensionFixture(
  new TableExtension({ editor: false }),
);

const doc = b.doc(
  b.p("before"),
  b.table(b.thr(b.th("a1"), b.th("a2")), b.tr(b.td("b1"), b.td("b2"))),
  b.p("after"),
);

const above = -10;
const below = 2000;

let view: EditorView | null = null;

afterEach(() => {
  document.body.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  view?.destroy();
  view?.dom.remove();
  view = null;
});

function drag(...ys: Array<number>): EditorView {
  const target = mount();
  const [start, ...moves] = ys;
  mouse(target, "mousedown", start);
  for (const y of moves) {
    mouse(target, "mousemove", y);
  }
  return target;
}

function mount(
  root = document,
  props: Partial<DirectEditorProps> = {},
): EditorView {
  const place = root.createElement("div");
  root.body.append(place);
  const mounted = new EditorView(place, {
    ...props,
    handleScrollToSelection: (): boolean => true,
    state: EditorState.create({ doc, plugins: pmu.plugins() }),
  });
  mounted.posAtCoords = ({ top }): ReturnType<EditorView["posAtCoords"]> =>
    top >= 0 && top <= mounted.state.doc.content.size
      ? { affinity: 0, inside: -1, pos: top }
      : null;
  mounted.dom.getBoundingClientRect = (): DOMRect =>
    DOMRect.fromRect({ height: 1000, width: 100, x: 0, y: 0 });
  view = mounted;
  return mounted;
}

function mouse(
  target: EditorView,
  type: "mousedown" | "mousemove" | "mouseup",
  y: number,
  x = 10,
): void {
  targetAt(target, y).dispatchEvent(
    new MouseEvent(type, {
      bubbles: true,
      buttons: type === "mouseup" ? 0 : 1,
      cancelable: true,
      clientX: x,
      clientY: y,
    }),
  );
}

function selectedCells(target: EditorView): Array<string | undefined> {
  const { selection } = target.state;
  return selection instanceof CellSelection
    ? [selection.$anchorCell, selection.$headCell].map(
        ($cell) => $cell.nodeAfter?.textContent,
      )
    : [];
}

function targetAt(target: EditorView, y: number): Element {
  const { body } = target.dom.ownerDocument;
  if (y < 0 || y > target.state.doc.content.size) {
    return body;
  }
  const { node } = target.domAtPos(y);
  return node.nodeType === node.ELEMENT_NODE
    ? (node as Element)
    : (node.parentElement ?? body);
}

function textRange(target: EditorView): [number, number] | null {
  const { selection } = target.state;
  return selection instanceof TextSelection
    ? [selection.anchor, selection.head]
    : null;
}

const beforeEnd = posOf(doc, "before") + "before".length;
const afterStart = posOf(doc, "after");

describe("a drag from a cell", () => {
  test("down out of the table takes in the table and the text up to the pointer", () => {
    const target = drag(posOf(doc, "a1"), posOf(doc, "after") + 2);

    expect(textRange(target)).toStrictEqual([beforeEnd, afterStart + 2]);
  });

  test("rendered in another window, e.g. an iframe, out of the table takes in the table", () => {
    const iframe = document.createElement("iframe");
    document.body.append(iframe);
    onTestFinished(() => {
      iframe.remove();
    });
    const root = (iframe.contentWindow as unknown as typeof window).document;
    const target = mount(root, {
      nodeViews: {
        [new TableHeaderExtension().proseMirrorNodeName()]: (): NodeView => {
          const dom = root.createElement("th");
          return { contentDOM: dom, dom };
        },
      },
    });
    mouse(target, "mousedown", posOf(doc, "a1"));
    mouse(target, "mousemove", posOf(doc, "after") + 2);

    expect(textRange(target)).toStrictEqual([beforeEnd, afterStart + 2]);
  });

  test("up out of the table takes in the table and the text up to the pointer", () => {
    const target = drag(posOf(doc, "b2"), posOf(doc, "before") + 2);

    expect(textRange(target)).toStrictEqual([
      afterStart,
      posOf(doc, "before") + 2,
    ]);
  });

  test("through other cells and out of the table takes in the table", () => {
    const target = drag(
      posOf(doc, "a1"),
      posOf(doc, "b2"),
      posOf(doc, "after") + 2,
    );

    expect(textRange(target)).toStrictEqual([beforeEnd, afterStart + 2]);
  });

  test("out of the table and back into it selects cells", () => {
    const target = drag(
      posOf(doc, "a1"),
      posOf(doc, "after") + 2,
      posOf(doc, "b2"),
    );

    expect(selectedCells(target)).toStrictEqual(["a1", "b2"]);
  });

  test("out of the table, back in and out again takes in the table", () => {
    const target = drag(
      posOf(doc, "a1"),
      posOf(doc, "after") + 2,
      posOf(doc, "b2"),
      posOf(doc, "after") + 3,
    );

    expect(textRange(target)).toStrictEqual([beforeEnd, afterStart + 3]);
  });

  test("past the editor's top takes in everything up to the document's start", () => {
    const target = drag(posOf(doc, "b1"), above);

    expect(textRange(target)).toStrictEqual([afterStart, 1]);
  });

  test("past the editor's bottom takes in everything up to the document's end", () => {
    const target = drag(posOf(doc, "a2"), below);

    expect(textRange(target)).toStrictEqual([beforeEnd, doc.content.size - 1]);
  });

  test("beside the table selects cells", () => {
    const target = mount();
    mouse(target, "mousedown", posOf(doc, "a1"));
    mouse(target, "mousemove", posOf(doc, "b2"), 500);

    expect(selectedCells(target)).toStrictEqual(["a1", "b2"]);
  });

  test("within the table selects cells", () => {
    const target = drag(posOf(doc, "a1"), posOf(doc, "b2"));

    expect(selectedCells(target)).toStrictEqual(["a1", "b2"]);
  });

  test("keeps its selection after the button is released", () => {
    const target = drag(posOf(doc, "a1"), posOf(doc, "after") + 2);
    mouse(target, "mouseup", posOf(doc, "after") + 2);

    expect(textRange(target)).toStrictEqual([beforeEnd, afterStart + 2]);
  });

  test("doesn't change the selection after the button is released", () => {
    const target = drag(posOf(doc, "a1"), posOf(doc, "b2"));
    mouse(target, "mouseup", posOf(doc, "b2"));
    mouse(target, "mousemove", posOf(doc, "after") + 2);

    expect(selectedCells(target)).toStrictEqual(["a1", "b2"]);
  });
});
