import { tests } from "commonmark-spec";
import { DOMSerializer, type Node as ProseMirrorNode } from "prosemirror-model";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { describe, expect, test } from "vitest";
import { parseHTML, renderProseMirror } from "vitest-prosemirror";

import { CodeBlockExtension } from "../../src/code-block/CodeBlockExtension";
import { createExtensionFixture } from "../utils/fixture";
import { handleTextInput } from "../utils/input";

interface Attrs {
  lang: string | null;
  meta: string | null;
}

const fx = createExtensionFixture(new CodeBlockExtension());
const parser = unified().use(remarkParse);

function commonMarkFence(line: string): Attrs | null {
  const { children } = parser.parse(`${line}\n`);
  const [node] = children;
  if (children.length !== 1 || node.type !== "code" || node.value !== "") {
    return null;
  }
  return { lang: node.lang ?? null, meta: node.meta ?? null };
}

function enter(line: string): ProseMirrorNode | null {
  const editor = renderProseMirror(fx.b.doc(fx.b.p(line)), {
    editorProps: {
      plugins: fx.pmu.plugins(),
    },
  });
  editor.setSelection("end");
  editor.type("{Enter}");
  return editor.doc.firstChild;
}

const lines = [
  ...new Set(
    tests
      .filter((example) => example.section === "Fenced code blocks")
      .map((example) => example.markdown.split("\n")[0]),
  ),
  "```js title=a.js",
  "~~~ ~foo bar",
  "~~~ a`b c",
  "``` a`b",
  "```js ```",
  "~~~js ~~~",
  "```a&amp;b",
  "```c\\#",
  "```js x",
  "```js\tx",
  "\t```js",
  " ```js",
];
const typeable = /^ {0,3}(?:`{3}|~{3})[^\t ]*$/u;
const isTypeableFence = (line: string): boolean =>
  typeable.test(line) && commonMarkFence(line) !== null;
const fenceLines = lines.filter((line) => isTypeableFence(line));
const otherLines = lines.filter((line) => !isTypeableFence(line));

const quotesAndWhitespace: Array<Attrs> = [
  { lang: "js x", meta: null },
  { lang: "js", meta: 'title="&lt;x"' },
  { lang: "js", meta: "a\nb" },
  { lang: "js", meta: "x  " },
];

const awkwardValues: Array<Attrs> = [
  ...quotesAndWhitespace,
  { lang: "a&amp;b", meta: null },
  { lang: "a&b", meta: null },
  { lang: "&lt;", meta: null },
  { lang: "a\\_b", meta: null },
  { lang: "a\\b", meta: null },
  { lang: "a`b", meta: null },
  { lang: "a~b", meta: null },
  { lang: "~foo", meta: null },
  { lang: "c#", meta: null },
  { lang: "日本語", meta: null },
  { lang: "js", meta: "a`b" },
  { lang: "js", meta: "&#x60;" },
  { lang: "js", meta: "a\\*b" },
];

describe("CodeBlockExtension info string", () => {
  test("text ending in a space inserted in one go converts the fence", () => {
    const plugin = fx.pmu.inputRulesPlugin();
    const editor = renderProseMirror(fx.b.doc(fx.b.p("```")), {
      editorProps: { plugins: [plugin] },
    });
    editor.setSelection("end");

    handleTextInput(editor, plugin, 4, 4, "js ");

    expect(editor.doc.firstChild?.type.name).toBe("code_block");
    expect({ ...editor.doc.firstChild?.attrs }).toStrictEqual({
      lang: "js",
      meta: null,
    });
  });

  test("an input method replacing a range in a fence line keeps the text literal", () => {
    const plugin = fx.pmu.inputRulesPlugin();
    const editor = renderProseMirror(fx.b.doc(fx.b.p("```js_teh")), {
      editorProps: { plugins: [plugin] },
    });
    editor.setSelection("end");

    const handled = handleTextInput(editor, plugin, 7, 10, "the");

    expect(handled).toBe(true);
    expect(editor.doc).toEqualProseMirrorNode(fx.b.doc(fx.b.p("```js_the")));
    expect(editor.state.selection.from).toBe(10);
  });

  test("an input method replacing a range with the fourth space converts the paragraph", () => {
    const plugin = fx.pmu.inputRulesPlugin();
    const editor = renderProseMirror(fx.b.doc(fx.b.p("   x")), {
      editorProps: { plugins: [plugin] },
    });
    editor.setSelection("end");

    const handled = handleTextInput(editor, plugin, 4, 5, " ");

    expect(handled).toBe(true);
    expect(editor.doc).toEqualProseMirrorNode(fx.b.doc(fx.b.code_block()));
  });

  test("a space typed over a selection at the end of a fence line converts it", () => {
    expect(fx).toTransformTextInput(
      (b) => [b.p("```js<a>xyz<b>")],
      { anchor: "a", head: "b" },
      " ",
      (b) => [b.code_block({ lang: "js" }, "<cursor>")],
      "```js\n```",
    );
  });

  test("text typed over a selection in a fence line stays literal", () => {
    expect(fx).toTransformTextInput(
      (b) => [b.p("```a<a>xyz<b>c")],
      { anchor: "a", head: "b" },
      "b",
      (b) => [b.p("```ab<cursor>c")],
      "\\`\\`\\`abc",
    );
  });

  test("a fourth space typed over a selection converts the paragraph, keeping the text after it", () => {
    expect(fx).toTransformTextInput(
      (b) => [b.p("   <a>xyz<b>foo")],
      { anchor: "a", head: "b" },
      " ",
      (b) => [b.code_block("<cursor>foo")],
      "```\nfoo\n```",
    );
  });

  test.each([
    ["```js", " "],
    ["```js", "x"],
    ["   ", " "],
  ])(
    "after %j, %j typed over a selection across paragraphs is left to the default handling",
    (line, text) => {
      const plugin = fx.pmu.inputRulesPlugin();
      const editor = renderProseMirror(fx.b.doc(fx.b.p(line), fx.b.p("foo")), {
        editorProps: { plugins: [plugin] },
      });
      const before = editor.doc;

      const handled = handleTextInput(
        editor,
        plugin,
        line.length + 1,
        line.length + 6,
        text,
      );

      expect(handled).toBe(false);
      expect(editor.doc).toEqualProseMirrorNode(before);
    },
  );

  test("`Enter` over a selection at the end of a fence line does not convert it", () => {
    expect(fx).toTransformInput(
      (b) => [b.p("```js<a>xyz<b>")],
      { anchor: "a", head: "b" },
      "{Enter}",
      (b) => [b.p("```js"), b.p("<cursor>")],
      "\\`\\`\\`js",
    );
  });

  test.each(fenceLines)(
    "`Enter` after %j converts it as CommonMark reads it",
    (line) => {
      const node = enter(line);

      expect(node?.type.name).toBe("code_block");
      expect({ ...node?.attrs }).toStrictEqual(commonMarkFence(line));
    },
  );

  test.each(otherLines)(
    "`Enter` after %j, which CommonMark doesn't read as a fence followed by at most one word, does not convert it",
    (line) => {
      expect(enter(line)?.type.name).toBe("paragraph");
    },
  );

  test.each(awkwardValues)("%o round-trips through Markdown", (attrs) => {
    const doc = fx.b.doc(fx.b.code_block(attrs, "x"));

    expect({
      ...fx.pmu.parse(fx.pmu.serialize(doc)).firstChild?.attrs,
    }).toStrictEqual(attrs);
  });

  test.each(quotesAndWhitespace)("%o round-trips through HTML", (attrs) => {
    const node = fx.resolveNodes(fx.b.code_block(attrs, "x"))[0];
    const container = document.createElement("div");
    container.appendChild(
      DOMSerializer.fromSchema(fx.schema).serializeNode(node),
    );

    expect({
      ...parseHTML(container.innerHTML, fx.schema).firstChild?.attrs,
    }).toStrictEqual(attrs);
  });
});
