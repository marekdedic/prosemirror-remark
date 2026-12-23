import type { Node as ProseMirrorNode } from "prosemirror-model";
import type { Extension } from "prosemirror-unified";
import type { EditorView } from "prosemirror-view";

import { NodeSelection, Plugin, type PluginView } from "prosemirror-state";
import {
  type Options,
  type ProseMirrorEditor,
  renderProseMirror,
} from "vitest-prosemirror";

import { createTestProseMirrorUnified } from "./fixture";

export interface MountedEditor {
  editor: ProseMirrorEditor;
  view: EditorView;
}

export interface NodeViewFixture extends MountedEditor {
  /** The markdown the editor currently holds, without the trailing newline. */
  markdown(): string;
}

export function controlOf<T extends HTMLElement>(
  popover: HTMLElement,
  selector: string,
  elementType: new () => T,
): T {
  const element = popover.querySelector(selector);
  if (!(element instanceof elementType)) {
    throw new Error(`The popover has no ${selector}`);
  }
  return element;
}

export function enterImageUrl(
  editor: ProseMirrorEditor,
  pos: number,
  src: string,
): Element | null {
  editor.setSelection(NodeSelection.create(editor.doc, pos));
  editor
    .element("img")
    .dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }),
    );
  const field = document.activeElement;
  if (field instanceof HTMLInputElement) {
    typeInField(field, src);
  }
  return field;
}

export function mount(
  doc: ProseMirrorNode,
  editorProps: Options["editorProps"] = {},
): MountedEditor {
  let view: EditorView | undefined;
  const capture = new Plugin({
    view: (editorView): PluginView => {
      view = editorView;
      return {};
    },
  });
  const editor = renderProseMirror(doc, {
    editorProps: {
      ...editorProps,
      plugins: [...(editorProps.plugins ?? []), capture],
    },
  });
  if (view === undefined) {
    throw new Error("The editor wasn't mounted");
  }
  return { editor, view };
}

export function pasteText(field: HTMLInputElement, text: string): boolean {
  const inserted = field.dispatchEvent(
    new InputEvent("beforeinput", {
      cancelable: true,
      data: text,
      inputType: "insertFromPaste",
    }),
  );
  if (inserted) {
    field.setRangeText(
      text,
      field.selectionStart ?? field.value.length,
      field.selectionEnd ?? field.value.length,
      "end",
    );
    field.dispatchEvent(new InputEvent("input", { bubbles: true }));
  }
  return inserted;
}

export function popoverOf(fx: NodeViewFixture, name: string): HTMLElement {
  const element = fx.view.dom.parentElement?.querySelector(
    `.prosemirror-remark-${name}-editor`,
  );
  if (!(element instanceof HTMLElement)) {
    throw new Error(`There's no ${name} popover`);
  }
  return element;
}

export function pressKey(
  target: Element,
  key: string,
  modifiers: KeyboardEventInit = {},
): boolean {
  return target.dispatchEvent(
    new KeyboardEvent("keydown", {
      bubbles: true,
      cancelable: true,
      key,
      ...modifiers,
    }),
  );
}

export function renderNodeView(
  extension: Extension,
  markdown: string,
  otherExtensions: Array<Extension> = [],
  editorProps: Options["editorProps"] = {},
): NodeViewFixture {
  const pmu = createTestProseMirrorUnified(extension, otherExtensions);
  const { editor, view } = mount(pmu.parse(markdown), {
    ...editorProps,
    nodeViews: pmu.nodeViews(),
    plugins: [...(editorProps.plugins ?? []), ...pmu.plugins()],
  });
  return {
    editor,
    markdown: (): string => pmu.serialize(editor.doc).trimEnd(),
    view,
  };
}

export function typeInField(field: HTMLInputElement, value: string): void {
  field.value = value;
  field.dispatchEvent(new InputEvent("input", { bubbles: true }));
}
