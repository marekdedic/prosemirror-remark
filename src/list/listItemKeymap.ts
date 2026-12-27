import type { Attrs, NodeType } from "prosemirror-model";

import {
  liftListItem,
  sinkListItem,
  splitListItem,
} from "prosemirror-schema-list";
import {
  type Command,
  type EditorState,
  NodeSelection,
  TextSelection,
  type Transaction,
} from "prosemirror-state";

import { isTable, tableDepth } from "../table/tableRole";
import { isListItem } from "./listNodes";

export function listItemKeymap(
  itemType: NodeType,
  newItemAttrs?: Attrs,
): Record<string, Command> {
  const itemTypes = Object.values(itemType.schema.nodes).filter(isListItem);
  const split =
    newItemAttrs === undefined
      ? splitListItem(itemType)
      : splitListItemWithAttrs(itemType, newItemAttrs);
  const lift = liftListItem(itemTypes);
  return {
    Enter: (state, dispatch): boolean =>
      state.selection.$from.parent.type.spec.code !== true &&
      (exitLoneEmptyListItem(state, dispatch) ||
        (!isInlineNodeSelected(state.selection) && split(state, dispatch)) ||
        (isInEmptyNestedListItem(state.selection) && lift(state, dispatch))),
    "Shift-Tab": outsideTables(lift),
    Tab: outsideTables(sinkListItem(itemTypes)),
  };
}

// In an empty item that is the only item of a list not nested in another,
// keeps the list and moves to an empty paragraph after it, which is added if
// there isn't one. `splitListItem` would lift the item out, removing the list.
function exitLoneEmptyListItem(
  state: EditorState,
  dispatch?: (tr: Transaction) => void,
): boolean {
  const { $from, empty } = state.selection;
  const paragraph = state.schema.nodes["paragraph"];
  if (
    !empty ||
    $from.depth < 3 ||
    $from.parent.type !== paragraph ||
    $from.parent.content.size !== 0 ||
    !isListItem($from.node(-1).type) ||
    $from.node(-1).childCount !== 1 ||
    $from.node(-2).childCount !== 1 ||
    isListItem($from.node(-3).type)
  ) {
    return false;
  }
  const container = $from.node(-3);
  const index = $from.indexAfter(-3);
  if (!container.canReplaceWith(index, index, paragraph)) {
    return false;
  }
  if (dispatch) {
    const after = $from.after(-2);
    const next = container.maybeChild(index);
    const tr = state.tr;
    if (next?.type !== paragraph || next.content.size !== 0) {
      tr.insert(after, paragraph.create());
    }
    dispatch(
      tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView(),
    );
  }
  return true;
}

// Also true for a selection from the start of the text that leaves some of it
function isBeforeItemText({ $from, $to }: EditorState["selection"]): boolean {
  return (
    $from.index(-1) === 0 &&
    $from.parentOffset === 0 &&
    $from.sameParent($to) &&
    $to.parentOffset < $to.parent.content.size
  );
}

// Unlike `splitListItem`, works when the outer item has a different type.
function isInEmptyNestedListItem({
  $from,
  empty,
}: EditorState["selection"]): boolean {
  return (
    empty &&
    $from.depth >= 3 &&
    $from.parent.content.size === 0 &&
    isListItem($from.node(-1).type) &&
    $from.indexAfter(-1) === $from.node(-1).childCount &&
    isListItem($from.node(-3).type) &&
    $from.indexAfter(-2) === $from.node(-2).childCount
  );
}

// Left to the node's own extension, whichever comes first, as splitting the item
// would delete the node
function isInlineNodeSelected(selection: EditorState["selection"]): boolean {
  return selection instanceof NodeSelection && selection.node.isInline;
}

// In a table, the keys are for its cells, not for the item the table is in
function outsideTables(command: Command): Command {
  return (state, dispatch, view): boolean => {
    const { selection } = state;
    return (
      tableDepth(selection.$from) === null &&
      !(selection instanceof NodeSelection && isTable(selection.node)) &&
      command(state, dispatch, view)
    );
  };
}

// `itemAttrs` replaces the new item's attributes rather than merging them.
function splitListItemWithAttrs(itemType: NodeType, attrs: Attrs): Command {
  return (state, dispatch): boolean => {
    const { $from } = state.selection;
    if ($from.depth < 2) {
      return false;
    }
    const itemAttrs = $from.node(-1).attrs;
    const newItemAttrs = { ...itemAttrs, ...attrs };
    if (!isBeforeItemText(state.selection)) {
      return splitListItem(itemType, newItemAttrs)(state, dispatch);
    }
    // The text moves to the second item, so the first one is the new one
    return splitListItem(itemType, itemAttrs)(
      state,
      dispatch &&
        ((tr): void => {
          dispatch(tr.setNodeMarkup($from.before(-1), null, newItemAttrs));
        }),
    );
  };
}
