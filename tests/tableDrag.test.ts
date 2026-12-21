import type { Node as ProseMirrorNode } from "prosemirror-model";

import { EditorState, TextSelection } from "prosemirror-state";
import { CellSelection } from "prosemirror-tables";
import { EditorView } from "prosemirror-view";
import { afterEach, describe, expect, test } from "vitest";

import { TableExtension } from "../src/syntax-extensions/TableExtension";
import { createExtensionFixture } from "./utils/fixture";

const { b, pmu } = createExtensionFixture(
  new TableExtension({ editor: false }),
);

const doc = b.doc(
  b.p("before"),
  b.table(b.thr(b.th("a1"), b.th("a2")), b.tr(b.td("b1"), b.td("b2"))),
  b.p("after"),
) as unknown as ProseMirrorNode;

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

function mount(): EditorView {
  const place = document.createElement("div");
  document.body.append(place);
  const mounted = new EditorView(place, {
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

function posOf(text: string): number {
  let found = -1;
  doc.descendants((node, pos) => {
    if (node.isText && node.text?.includes(text) === true) {
      found = pos + node.text.indexOf(text);
    }
  });
  return found;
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
  if (y < 0 || y > target.state.doc.content.size) {
    return document.body;
  }
  const { node } = target.domAtPos(y);
  return node instanceof Element ? node : (node.parentElement ?? document.body);
}

function textRange(target: EditorView): [number, number] | null {
  const { selection } = target.state;
  return selection instanceof TextSelection
    ? [selection.anchor, selection.head]
    : null;
}

const beforeEnd = posOf("before") + "before".length;
const afterStart = posOf("after");

describe("a drag from a cell", () => {
  test("down out of the table takes in the table and the text up to the pointer", () => {
    const target = drag(posOf("a1"), posOf("after") + 2);

    expect(textRange(target)).toStrictEqual([beforeEnd, afterStart + 2]);
  });

  test("up out of the table takes in the table and the text up to the pointer", () => {
    const target = drag(posOf("b2"), posOf("before") + 2);

    expect(textRange(target)).toStrictEqual([afterStart, posOf("before") + 2]);
  });

  test("through other cells and out of the table takes in the table", () => {
    const target = drag(posOf("a1"), posOf("b2"), posOf("after") + 2);

    expect(textRange(target)).toStrictEqual([beforeEnd, afterStart + 2]);
  });

  test("out of the table and back into it selects cells", () => {
    const target = drag(posOf("a1"), posOf("after") + 2, posOf("b2"));

    expect(selectedCells(target)).toStrictEqual(["a1", "b2"]);
  });

  test("out of the table, back in and out again takes in the table", () => {
    const target = drag(
      posOf("a1"),
      posOf("after") + 2,
      posOf("b2"),
      posOf("after") + 3,
    );

    expect(textRange(target)).toStrictEqual([beforeEnd, afterStart + 3]);
  });

  test("past the editor's top takes in everything up to the document's start", () => {
    const target = drag(posOf("b1"), above);

    expect(textRange(target)).toStrictEqual([afterStart, 1]);
  });

  test("past the editor's bottom takes in everything up to the document's end", () => {
    const target = drag(posOf("a2"), below);

    expect(textRange(target)).toStrictEqual([beforeEnd, doc.content.size - 1]);
  });

  test("beside the table selects cells", () => {
    const target = mount();
    mouse(target, "mousedown", posOf("a1"));
    mouse(target, "mousemove", posOf("b2"), 500);

    expect(selectedCells(target)).toStrictEqual(["a1", "b2"]);
  });

  test("within the table selects cells", () => {
    const target = drag(posOf("a1"), posOf("b2"));

    expect(selectedCells(target)).toStrictEqual(["a1", "b2"]);
  });

  test("keeps its selection after the button is released", () => {
    const target = drag(posOf("a1"), posOf("after") + 2);
    mouse(target, "mouseup", posOf("after") + 2);

    expect(textRange(target)).toStrictEqual([beforeEnd, afterStart + 2]);
  });

  test("doesn't change the selection after the button is released", () => {
    const target = drag(posOf("a1"), posOf("b2"));
    mouse(target, "mouseup", posOf("b2"));
    mouse(target, "mousemove", posOf("after") + 2);

    expect(selectedCells(target)).toStrictEqual(["a1", "b2"]);
  });
});
