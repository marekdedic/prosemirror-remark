import type { Node as ProseMirrorNode } from "prosemirror-model";
import type { Plugin } from "prosemirror-state";
import type { ProseMirrorEditor } from "vitest-prosemirror";

export interface DropInput {
  at: FindPosition;
  copy?: boolean;
  dragged?: string;
  external?: Record<string, string>;
}

type FindPosition = (doc: ProseMirrorNode) => number;

export function drop(
  editor: ProseMirrorEditor,
  { at, copy = false, dragged, external }: DropInput,
): void {
  editor.command((state, _dispatch, view) => {
    if (view === undefined) {
      return false;
    }
    const pointAt = (pos: number): void => {
      view.posAtCoords = (): ReturnType<typeof view.posAtCoords> => ({
        affinity: 0,
        inside: -1,
        pos,
      });
    };
    const fire = (type: string, target: Element): void => {
      const data = new Map(Object.entries(external ?? {}));
      target.dispatchEvent(
        Object.assign(
          new MouseEvent(type, {
            bubbles: true,
            cancelable: true,
            ctrlKey: copy,
          }),
          {
            dataTransfer: {
              clearData: (): void => {
                data.clear();
              },
              files: [],
              getData: (format: string): string => data.get(format) ?? "",
              setData: (format: string, value: string): void => {
                data.set(format, value);
              },
            },
          },
        ),
      );
    };
    if (external === undefined) {
      pointAt(dragged === undefined ? state.selection.from : -1);
      fire(
        "dragstart",
        dragged === undefined ? view.dom : editor.element(dragged),
      );
    }
    pointAt(at(state.doc));
    fire("drop", view.dom);
    return true;
  });
}

export function handleTextInput(
  editor: ProseMirrorEditor,
  plugin: Plugin,
  from: number,
  to: number,
  text: string,
): boolean {
  return editor.command((state, _dispatch, view) =>
    view === undefined
      ? false
      : (plugin.props.handleTextInput?.call(
          plugin,
          view,
          from,
          to,
          text,
          () => state.tr,
        ) ?? false),
  );
}
