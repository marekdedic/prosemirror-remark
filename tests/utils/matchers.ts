import { history, undo } from "prosemirror-history";
import {
  DOMParser,
  DOMSerializer,
  Fragment,
  type Node as ProseMirrorNode,
} from "prosemirror-model";
import {
  type Command,
  type Plugin,
  type Selection,
  TextSelection,
} from "prosemirror-state";
import {
  MarkExtension,
  NodeExtension,
  type SyntaxExtension,
} from "prosemirror-unified";
import { expect, type MatcherState, type SyncMatcherResult, vi } from "vitest";
import {
  parseHTML,
  type PasteInput,
  type ProseMirrorEditor,
  renderProseMirror,
  type TesterSelection,
} from "vitest-prosemirror";

import type {
  BuiltNode,
  ExtensionFixture,
  TestBuilders,
  UnistLike,
} from "./fixture";

import { drop, type DropInput, handleTextInput } from "./input";

export type EditorSelection =
  ((doc: ProseMirrorNode) => Selection) | TesterSelection;

type Build<T> = (b: TestBuilders) => T;

type InlineMarkdownOutput = { intraword: string; spaced: string } | string;

interface InputVariant {
  after: ProseMirrorNode;
  before: ProseMirrorNode;
  editorInput: string;
  markdown: string;
  name: string;
}

type TaggedNode = ProseMirrorNode & {
  tag: Partial<Record<string, number>>;
};

function assertMarkExtension(
  extension: SyntaxExtension<UnistLike>,
): asserts extension is MarkExtension<UnistLike> {
  if (!(extension instanceof MarkExtension)) {
    throw new Error(
      `Expected a MarkExtension but got ${extension.constructor.name}`,
    );
  }
}

function assertNodeExtension(
  extension: SyntaxExtension<UnistLike>,
): asserts extension is NodeExtension<UnistLike> {
  if (!(extension instanceof NodeExtension)) {
    throw new Error(
      `Expected a NodeExtension but got ${extension.constructor.name}`,
    );
  }
}

function expectedSelection(
  doc: ProseMirrorNode,
  expected: ProseMirrorNode,
): Selection | null {
  const { anchor, cursor, head } = (expected as TaggedNode).tag;
  if (cursor !== undefined) {
    if (anchor !== undefined || head !== undefined) {
      throw new Error("Expected either <cursor> or <anchor> and <head>");
    }
    return TextSelection.create(doc, cursor);
  }
  if (anchor === undefined && head === undefined) {
    return null;
  }
  if (anchor === undefined || head === undefined) {
    throw new Error("Expected both <anchor> and <head>");
  }
  return TextSelection.create(doc, anchor, head);
}

function matcherResult(
  assertion: () => void,
  notMessage: string,
): SyncMatcherResult {
  try {
    assertion();
    return { message: () => notMessage, pass: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { message: () => message, pass: false };
  }
}

function nodesEqual(
  actual: ProseMirrorNode,
  expected: ProseMirrorNode,
): SyncMatcherResult {
  return matcherResult(() => {
    expect(actual).toEqualProseMirrorNode(expected);
  }, "expected ProseMirror nodes to differ");
}

function noWarningsLogged(
  calls: Array<Array<unknown>>,
  ctx: MatcherState,
): SyncMatcherResult {
  return {
    message: () =>
      `expected console.warn not to have been called, but it was called with\n${ctx.utils.printReceived(
        calls,
      )}`,
    pass: calls.length === 0,
  };
}

function renderDOM(
  fx: ExtensionFixture<UnistLike>,
  source: Build<Array<BuiltNode>>,
): HTMLElement {
  const container = document.createElement("div");
  container.appendChild(
    DOMSerializer.fromSchema(fx.schema).serializeFragment(
      Fragment.from(fx.resolveNodes(source(fx.b))),
    ),
  );
  return container;
}

function runEditorInput(
  fx: ExtensionFixture<UnistLike>,
  before: ProseMirrorNode,
  selection: EditorSelection,
  editorInput: ((editor: ProseMirrorEditor) => SyncMatcherResult) | string,
  after: ProseMirrorNode,
  markdownOutput: string,
  ctx: MatcherState,
  plugins: Array<Plugin> = [],
): SyncMatcherResult {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    const editor = renderProseMirror(before, {
      editorProps: {
        plugins: [...fx.pmu.plugins(), ...plugins],
      },
    });
    setSelection(editor, selection);
    if (typeof editorInput === "string") {
      editor.type(editorInput);
    } else {
      const input = editorInput(editor);
      if (!input.pass) {
        return input;
      }
    }

    const nodes = nodesEqual(editor.doc, after);
    if (!nodes.pass) {
      return nodes;
    }
    const selected = selectionMatches(editor, after);
    if (!selected.pass) {
      return selected;
    }
    const serialized = fx.pmu.serialize(editor.doc).replace(/\n$/gu, "");
    if (serialized !== markdownOutput) {
      return {
        message: () =>
          `expected serialisation\n${ctx.utils.printReceived(
            serialized,
          )}\nto equal\n${ctx.utils.printExpected(markdownOutput)}`,
        pass: false,
      };
    }
    return noWarningsLogged([...warn.mock.calls], ctx);
  } finally {
    warn.mockRestore();
  }
}

function runInputVariants(
  fx: ExtensionFixture<UnistLike>,
  variants: Array<InputVariant>,
  ctx: MatcherState,
): SyncMatcherResult {
  for (const variant of variants) {
    const result = runEditorInput(
      fx,
      variant.before,
      "end",
      variant.editorInput,
      variant.after,
      variant.markdown,
      ctx,
    );
    if (!result.pass) {
      return {
        message: () => `${variant.name}: ${result.message()}`,
        pass: false,
      };
    }
  }
  return { message: () => "expected input not to match", pass: true };
}

function selectionMatches(
  editor: ProseMirrorEditor,
  expected: ProseMirrorNode,
): SyncMatcherResult {
  const selection = expectedSelection(editor.doc, expected);
  return matcherResult(() => {
    if (selection !== null) {
      expect(editor).toHaveSelection(selection);
    }
  }, "expected the selection to differ");
}

function setSelection(
  editor: ProseMirrorEditor,
  selection: EditorSelection,
): void {
  editor.setSelection(
    typeof selection === "function" ? selection(editor.doc) : selection,
  );
}

expect.extend({
  toConvertProseMirrorNode(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    source: Build<BuiltNode>,
    target: Array<UnistLike>,
  ): SyncMatcherResult {
    const actual = fx.convertProseMirrorNode(fx.resolveNodes(source(fx.b))[0]);
    return {
      actual,
      expected: target,
      message: () => "expected ProseMirror -> unist conversion to match",
      pass: this.equals(actual, target, undefined, true),
    };
  },

  toConvertUnistNode(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    source: UnistLike,
    target: Build<Array<BuiltNode>>,
    injectNodes: Array<UnistLike> = [],
  ): SyncMatcherResult {
    const context: Record<string, unknown> = {};
    for (const node of injectNodes) {
      fx.convertUnistNode(node, context);
    }
    const actual = fx.convertUnistNode(source, context);
    fx.extension.postUnistToProseMirrorHook(context);
    const expected = fx.resolveNodes(target(fx.b));
    return {
      actual,
      expected,
      message: () => "expected unist -> ProseMirror conversion to match",
      pass: this.equals(actual, expected, undefined, true),
    };
  },

  toCopyText(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    nodes: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    text: string,
  ): SyncMatcherResult {
    const editor = renderProseMirror(fx.b.doc(...nodes(fx.b)), {
      editorProps: { plugins: fx.pmu.plugins() },
    });
    try {
      setSelection(editor, selection);
      const actual = editor.copy().text;
      return {
        actual,
        expected: text,
        message: () => "expected the copied text to match",
        pass: actual === text,
      };
    } finally {
      editor.destroy();
    }
  },

  toHandleUnistNode(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    name: string,
  ): SyncMatcherResult {
    const actual = fx.extension.unistNodeName();
    return {
      actual,
      expected: name,
      message: () => `expected handled unist node to be "${name}"`,
      pass: actual === name,
    };
  },

  toMatchUnistNode(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    node: UnistLike,
  ): SyncMatcherResult {
    return {
      message: () =>
        `expected the extension ${this.isNot ? "not " : ""}to match unist node ${this.utils.printReceived(node)}`,
      pass: fx.extension.unistToProseMirrorTest(node),
    };
  },

  toParseDOM(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    html: string,
    target: Build<Array<BuiltNode>>,
  ): SyncMatcherResult {
    const actual = parseHTML(html, fx.schema);
    const expected = fx.schema.nodes["doc"].create(
      {},
      fx.resolveNodes(target(fx.b)),
    );
    return nodesEqual(actual, expected);
  },

  toParseDOMInIframe(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    html: string,
    target: Build<Array<BuiltNode>>,
  ): SyncMatcherResult {
    const iframe = document.createElement("iframe");
    document.body.appendChild(iframe);
    try {
      const { body } = (iframe.contentWindow as unknown as typeof window)
        .document;
      body.innerHTML = html;
      const actual = DOMParser.fromSchema(fx.schema).parse(body);
      const expected = fx.schema.nodes["doc"].create(
        {},
        fx.resolveNodes(target(fx.b)),
      );
      return nodesEqual(actual, expected);
    } finally {
      iframe.remove();
    }
  },

  toProvideMark(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    name: string | null,
  ): SyncMatcherResult {
    const { extension } = fx;
    assertMarkExtension(extension);
    const actual = extension.proseMirrorMarkName();
    return {
      actual,
      expected: name,
      message: () => `expected provided mark to be ${String(name)}`,
      pass: actual === name,
    };
  },

  toProvideNode(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    name: string | null,
  ): SyncMatcherResult {
    const { extension } = fx;
    assertNodeExtension(extension);
    const actual = extension.proseMirrorNodeName();
    return {
      actual,
      expected: name,
      message: () => `expected provided node to be ${String(name)}`,
      pass: actual === name,
    };
  },

  toRenderAccessibleNames(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    source: Build<Array<BuiltNode>>,
    selector: string,
    names: Array<string>,
  ): SyncMatcherResult {
    const container = renderDOM(fx, source);
    const actual = Array.from(container.querySelectorAll(selector), (element) =>
      (element.getAttribute("aria-labelledby") ?? "")
        .split(/\s+/u)
        .filter((id) => id !== "")
        .map((id) => {
          const labels = container.querySelectorAll(`[id="${id}"]`);
          return labels.length === 1 ? labels[0].textContent : null;
        })
        .join(" "),
    );
    return {
      actual,
      expected: names,
      message: () => "expected rendered accessible names to match",
      pass: this.equals(actual, names),
    };
  },

  toRenderDOM(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    source: Build<Array<BuiltNode>>,
    html: RegExp | string,
  ): SyncMatcherResult {
    const actual = renderDOM(fx, source).innerHTML;
    return {
      actual,
      expected: html,
      message: () => "expected DOM rendering to match",
      pass: typeof html === "string" ? actual === html : html.test(actual),
    };
  },

  toReportKeymapApplicability(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    nodes: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    key: string,
    applicable: boolean,
  ): SyncMatcherResult {
    const doc = fx.b.doc(...nodes(fx.b));
    const editor = renderProseMirror(doc);
    setSelection(editor, selection);

    const command = fx.extension.proseMirrorKeymap(fx.schema)[key];
    // Invoked without dispatch, the command must only report applicability.
    if (command(editor.state) !== applicable) {
      return {
        actual: !applicable,
        expected: applicable,
        message: () =>
          `expected keymap applicability to be ${String(applicable)}`,
        pass: false,
      };
    }
    return nodesEqual(editor.doc, doc);
  },

  toRoundTripMarkdown(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    markdown: string,
    target: Build<Array<BuiltNode>>,
  ): SyncMatcherResult {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const doc = fx.pmu.parse(markdown);
      const nodes = nodesEqual(
        doc,
        fx.schema.nodes["doc"].create({}, fx.resolveNodes(target(fx.b))),
      );
      if (!nodes.pass) {
        return nodes;
      }
      const serialized = fx.pmu.serialize(doc).replace(/\n$/gu, "");
      if (serialized !== markdown) {
        return {
          message: () =>
            `expected serialisation\n${this.utils.printReceived(
              serialized,
            )}\nto equal\n${this.utils.printExpected(markdown)}`,
          pass: false,
        };
      }
      return noWarningsLogged([...warn.mock.calls], this);
    } finally {
      warn.mockRestore();
    }
  },

  toTransformBlockInput(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    editorInput: string,
    after: Build<Array<BuiltNode>>,
    markdownOutput: string,
  ): SyncMatcherResult {
    const blocks = after(fx.b);
    const { doc, paragraph } = fx.b;
    const begin = paragraph("BEGIN");
    return runInputVariants(
      fx,
      [
        {
          after: doc(...blocks),
          before: doc(paragraph()),
          editorInput,
          markdown: markdownOutput,
          name: "in an empty document",
        },
        {
          after: doc(begin, ...blocks),
          before: doc(begin, paragraph()),
          editorInput,
          markdown: `BEGIN\n\n${markdownOutput}`,
          name: "after a paragraph",
        },
      ],
      this,
    );
  },

  toTransformCommand(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    before: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    command: Command,
    after: Build<Array<BuiltNode>>,
    markdownOutput: string,
  ): SyncMatcherResult {
    return runEditorInput(
      fx,
      fx.b.doc(...before(fx.b)),
      selection,
      (editor) => ({
        message: () => "expected the command to apply",
        pass: editor.command(command),
      }),
      fx.b.doc(...after(fx.b)),
      markdownOutput,
      this,
    );
  },

  toTransformDrop(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    before: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    input: DropInput,
    after: Build<Array<BuiltNode>>,
    markdownOutput: string,
  ): SyncMatcherResult {
    return runEditorInput(
      fx,
      fx.b.doc(...before(fx.b)),
      selection,
      (editor) => {
        drop(editor, input);
        return { message: () => "expected the drop to apply", pass: true };
      },
      fx.b.doc(...after(fx.b)),
      markdownOutput,
      this,
    );
  },

  toTransformInlineInput(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    editorInput: string,
    contents: Build<Array<BuiltNode>>,
    markdownOutput: InlineMarkdownOutput,
  ): SyncMatcherResult {
    const { intraword, spaced } =
      typeof markdownOutput === "string"
        ? { intraword: markdownOutput, spaced: markdownOutput }
        : markdownOutput;
    const inline = fx.resolveNodes(contents(fx.b));
    const splits = editorInput.endsWith("{Enter}");
    const begin = fx.schema.text("BEGIN");
    const end = fx.schema.text("END");
    const paragraph = (nodes: Array<ProseMirrorNode>): ProseMirrorNode =>
      fx.schema.nodes["paragraph"].create({}, nodes);
    const doc = (nodes: Array<ProseMirrorNode>): ProseMirrorNode =>
      fx.schema.nodes["doc"].create(
        {},
        splits
          ? [paragraph(nodes), paragraph([end])]
          : [paragraph([...nodes, end])],
      );
    const endMarkdown = splits ? "\n\nEND" : "END";
    const spacedBegin = fx.schema.text("BEGIN ");
    const spacedEnd = fx.schema.text(" END");
    const spacedDoc = (nodes: Array<ProseMirrorNode>): ProseMirrorNode =>
      fx.schema.nodes["doc"].create(
        {},
        splits
          ? [paragraph(nodes), paragraph([end])]
          : [paragraph([...nodes, spacedEnd])],
      );
    return runInputVariants(
      fx,
      [
        {
          after: doc(inline),
          before: fx.schema.nodes["doc"].create({}, [paragraph([])]),
          editorInput: `${editorInput}END`,
          markdown: `${intraword}${endMarkdown}`,
          name: "at paragraph start",
        },
        {
          after: doc([begin, ...inline]),
          before: fx.schema.nodes["doc"].create({}, [paragraph([begin])]),
          editorInput: `${editorInput}END`,
          markdown: `BEGIN${intraword}${endMarkdown}`,
          name: "after text",
        },
        {
          after: spacedDoc([spacedBegin, ...inline]),
          before: fx.schema.nodes["doc"].create({}, [paragraph([spacedBegin])]),
          editorInput: `${editorInput}${splits ? "END" : " END"}`,
          markdown: `BEGIN ${spaced}${splits ? "\n\nEND" : " END"}`,
          name: "between spaces",
        },
      ],
      this,
    );
  },

  toTransformInput(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    before: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    editorInput: string,
    after: Build<Array<BuiltNode>>,
    markdownOutput: string,
  ): SyncMatcherResult {
    return runEditorInput(
      fx,
      fx.b.doc(...before(fx.b)),
      selection,
      editorInput,
      fx.b.doc(...after(fx.b)),
      markdownOutput,
      this,
    );
  },

  toTransformPaste(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    before: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    content: PasteInput,
    after: Build<Array<BuiltNode>>,
    markdownOutput: string,
  ): SyncMatcherResult {
    return runEditorInput(
      fx,
      fx.b.doc(...before(fx.b)),
      selection,
      (editor) => {
        editor.paste(content);
        return { message: () => "expected the paste to apply", pass: true };
      },
      fx.b.doc(...after(fx.b)),
      markdownOutput,
      this,
    );
  },

  toTransformTextInput(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    before: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    text: string,
    after: Build<Array<BuiltNode>>,
    markdownOutput: string,
  ): SyncMatcherResult {
    return runEditorInput(
      fx,
      fx.b.doc(...before(fx.b)),
      selection,
      (editor) => {
        const { from, to } = editor.state.selection;
        return {
          message: () => "expected an input rule to apply",
          pass: handleTextInput(
            editor,
            fx.pmu.inputRulesPlugin(),
            from,
            to,
            text,
          ),
        };
      },
      fx.b.doc(...after(fx.b)),
      markdownOutput,
      this,
    );
  },

  toUndoDrop(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    before: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    input: DropInput,
    after: Build<Array<BuiltNode>>,
    markdownOutput: string,
  ): SyncMatcherResult {
    return runEditorInput(
      fx,
      fx.b.doc(...before(fx.b)),
      selection,
      (editor) => {
        drop(editor, input);
        if (!editor.command(undo)) {
          return { message: () => "expected undo to apply", pass: false };
        }
        return { message: () => "expected undo not to apply", pass: true };
      },
      fx.b.doc(...after(fx.b)),
      markdownOutput,
      this,
      [history()],
    );
  },

  toUndoPaste(
    this: MatcherState,
    fx: ExtensionFixture<UnistLike>,
    before: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    content: PasteInput,
    after: Build<Array<BuiltNode>>,
    markdownOutput: string,
  ): SyncMatcherResult {
    return runEditorInput(
      fx,
      fx.b.doc(...before(fx.b)),
      selection,
      (editor) => {
        editor.paste(content);
        if (!editor.command(undo)) {
          return { message: () => "expected undo to apply", pass: false };
        }
        return { message: () => "expected undo not to apply", pass: true };
      },
      fx.b.doc(...after(fx.b)),
      markdownOutput,
      this,
      [history()],
    );
  },
});

interface ExtensionMatchers<R> {
  toConvertProseMirrorNode(
    source: Build<BuiltNode>,
    target: Array<UnistLike>,
  ): R;
  toConvertUnistNode(
    source: UnistLike,
    target: Build<Array<BuiltNode>>,
    injectNodes?: Array<UnistLike>,
  ): R;
  toCopyText(
    nodes: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    text: string,
  ): R;
  toHandleUnistNode(name: string): R;
  toMatchUnistNode(node: UnistLike): R;
  toParseDOM(html: string, target: Build<Array<BuiltNode>>): R;
  toParseDOMInIframe(html: string, target: Build<Array<BuiltNode>>): R;
  toProvideMark(name: string | null): R;
  toProvideNode(name: string | null): R;
  toRenderAccessibleNames(
    source: Build<Array<BuiltNode>>,
    selector: string,
    names: Array<string>,
  ): R;
  toRenderDOM(source: Build<Array<BuiltNode>>, html: RegExp | string): R;
  toReportKeymapApplicability(
    nodes: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    key: string,
    applicable: boolean,
  ): R;
  toRoundTripMarkdown(markdown: string, target: Build<Array<BuiltNode>>): R;
  toTransformBlockInput(
    editorInput: string,
    after: Build<Array<BuiltNode>>,
    markdownOutput: string,
  ): R;
  toTransformCommand(
    before: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    command: Command,
    after: Build<Array<BuiltNode>>,
    markdownOutput: string,
  ): R;
  toTransformDrop(
    before: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    input: DropInput,
    after: Build<Array<BuiltNode>>,
    markdownOutput: string,
  ): R;
  toTransformInlineInput(
    editorInput: string,
    contents: Build<Array<BuiltNode>>,
    markdownOutput: InlineMarkdownOutput,
  ): R;
  toTransformInput(
    before: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    editorInput: string,
    after: Build<Array<BuiltNode>>,
    markdownOutput: string,
  ): R;
  toTransformPaste(
    before: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    content: PasteInput,
    after: Build<Array<BuiltNode>>,
    markdownOutput: string,
  ): R;
  toTransformTextInput(
    before: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    text: string,
    after: Build<Array<BuiltNode>>,
    markdownOutput: string,
  ): R;
  toUndoDrop(
    before: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    input: DropInput,
    after: Build<Array<BuiltNode>>,
    markdownOutput: string,
  ): R;
  toUndoPaste(
    before: Build<Array<BuiltNode>>,
    selection: EditorSelection,
    content: PasteInput,
    after: Build<Array<BuiltNode>>,
    markdownOutput: string,
  ): R;
}

/* eslint-disable @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unused-vars -- Override for vitest matchers; the type parameters must match vitest's Matchers signature exactly */
declare module "vitest" {
  interface Matchers<
    R extends Promise<void> | void = Promise<void> | void,
    T = unknown,
  > extends ExtensionMatchers<R> {}
}
/* eslint-enable */
