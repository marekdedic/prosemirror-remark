import { ProseMirrorUnified } from "prosemirror-unified";
import { expect, test } from "vitest";
import { type ProseMirrorEditor, renderProseMirror } from "vitest-prosemirror";

import { GFMExtension } from "../../src/GFMExtension";

const pmu = new ProseMirrorUnified([new GFMExtension()]);

function bodyAligns(editor: ProseMirrorEditor): Array<string | null> {
  return editor.elements("td").map((cell) => cell.getAttribute("align"));
}

function mount(markdown: string): ProseMirrorEditor {
  return renderProseMirror(pmu.parse(markdown), {
    editorProps: { plugins: pmu.plugins() },
  });
}

test("body cells get their column's alignment", () => {
  const editor = mount(
    "* | a | b | c | d |\n  | :- | :-: | -: | - |\n  | e | f | g | h |\n\n| i |\n| - |\n| j |\n",
  );

  expect(bodyAligns(editor)).toStrictEqual([
    "left",
    "center",
    "right",
    null,
    null,
  ]);
});

test("the alignment follows the header", () => {
  const editor = mount("a\n\n| b |\n| - |\n| c |\n\nd\n");
  editor.command((state, dispatch) => {
    dispatch?.(state.tr.setNodeAttribute(5, "align", "right"));
    return true;
  });

  expect(bodyAligns(editor)).toStrictEqual(["right"]);

  editor.setSelection("end");
  editor.type("e");

  expect(bodyAligns(editor)).toStrictEqual(["right"]);
});

test("the alignment of body cells isn't copied", () => {
  const editor = mount("a\n\n| b |\n| -: |\n| c |\n\nd\n");
  editor.setSelection("all");

  expect(editor.copy().html).toContain("<td>c</td>");
});
