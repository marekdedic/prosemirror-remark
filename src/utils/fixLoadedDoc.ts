import type { EditorState, PluginView, Transaction } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

import { runInMicrotask } from "./runInMicrotask";

// A plugin's view that fixes the document once when the editor is created or
// given a new state, or when it first becomes editable, as no transaction led to
// what it was loaded with
export function fixLoadedDoc(
  view: EditorView,
  fix: (state: EditorState) => Transaction | null,
): PluginView {
  let checked = false;
  let destroyed = false;
  let queued = false;
  const check = (): void => {
    if (checked || queued) {
      return;
    }
    queued = true;
    // Not right away: the view may still be under construction, so an
    // app's `dispatchTransaction` couldn't reach it yet, or the app
    // may be in the middle of its own dispatch
    runInMicrotask(() => {
      queued = false;
      // A read-only editor isn't changed just by showing a document
      if (destroyed || checked || !view.editable) {
        return;
      }
      checked = true;
      const tr = fix(view.state);
      if (tr !== null) {
        view.dispatch(tr.setMeta("addToHistory", false));
      }
    });
  };
  check();
  return {
    destroy: (): void => {
      destroyed = true;
    },
    // An app can make a read-only editor editable with `setProps`
    update: (updatedView): void => {
      if (updatedView.editable) {
        check();
      }
    },
  };
}
