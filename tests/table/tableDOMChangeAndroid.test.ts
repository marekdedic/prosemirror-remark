// @vitest-environment-options { "userAgent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" }

import type { ProseMirrorEditor } from "vitest-prosemirror";

import { TextSelection } from "prosemirror-state";
import { ProseMirrorUnified } from "prosemirror-unified";
import { expect, test } from "vitest";

import { GFMExtension } from "../../src/GFMExtension";
import { createBuilders } from "../utils/fixture";
import { mount } from "../utils/node-view";

const pmu = new ProseMirrorUnified([
  new GFMExtension({ image: { editor: false } }),
]);
const b = createBuilders(pmu.schema());

const doc = b.doc(
  b.p(),
  b.table(b.thr(b.th("a1"), b.th("a2")), b.tr(b.td("b one"), b.td("b two"))),
  b.p(),
);

async function changeDOM(
  caret: number,
  change: (cells: Array<HTMLElement>) => void,
): Promise<ProseMirrorEditor> {
  const { editor, view } = mount(doc, { plugins: pmu.plugins() });
  view.focus();
  editor.setSelection(TextSelection.create(editor.doc, caret));
  change(Array.from(view.dom.querySelectorAll("th, td")));
  await wait(50);
  return editor;
}

async function wait(ms: number): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

test("runs in an Android user agent", () => {
  expect(navigator.userAgent).toContain("Android");
});

test("takes a block added in a cell for `Enter`", async () => {
  expect.assertions(2);

  const editor = await changeDOM(7, (cells): void => {
    const line = document.createElement("div");
    line.append(document.createElement("br"));
    cells[0].append(line);
  });

  expect(editor.doc).toEqualProseMirrorNode(doc);
  expect(editor.state.selection.from).toBe(20);
});

test("ignores a DOM change that merges two cells and deletes a word", async () => {
  expect.assertions(1);

  const editor = await changeDOM(22, (cells): void => {
    cells[2].replaceChildren("b b two");
    cells[3].remove();
  });

  expect(editor.doc).toEqualProseMirrorNode(doc);
});

test("ignores a DOM change that splits a cell", async () => {
  expect.assertions(2);

  const editor = await changeDOM(17, (cells): void => {
    const cell = document.createElement("td");
    cell.append("one");
    cells[2].replaceChildren("b ");
    cells[2].after(cell);
  });

  expect(editor.doc).toEqualProseMirrorNode(doc);
  expect(editor.state.selection.from).toBe(17);
});

test("ignores a DOM change that adds a cell and text in two cells", async () => {
  expect.assertions(2);

  const editor = await changeDOM(22, (cells): void => {
    const cell = document.createElement("td");
    cell.append("b twoYY");
    cells[2].replaceChildren("b oneX");
    cells[3].replaceWith(cell);
  });

  expect(editor.doc).toEqualProseMirrorNode(doc);
  expect(editor.state.selection.from).toBe(22);
});
