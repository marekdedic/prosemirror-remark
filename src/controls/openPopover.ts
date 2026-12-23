import type { Command, EditorState, PluginKey } from "prosemirror-state";

import { PopoverStack } from "./PopoverStack";

// A command that focuses the popover with the class name, drawn by the plugin
// with the key. Without a view, only whether it applies is checked, as menus do.
export function openPopover(
  key: PluginKey,
  className: string,
  applies: (state: EditorState) => boolean,
): Command {
  return (state, dispatch, view): boolean => {
    if (!applies(state)) {
      return false;
    }
    if (view === undefined) {
      return dispatch === undefined && key.get(state) !== undefined;
    }
    const popover = PopoverStack.find(view, className);
    if (!view.editable || popover === undefined) {
      return false;
    }
    return dispatch === undefined || popover.focus();
  };
}
