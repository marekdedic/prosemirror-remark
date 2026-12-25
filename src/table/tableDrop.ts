import type { EditorView } from "prosemirror-view";

import {
  Fragment,
  type Node as ProseMirrorNode,
  type ResolvedPos,
  type Schema,
  Slice,
} from "prosemirror-model";
import {
  NodeSelection,
  Selection,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import { dropPoint } from "prosemirror-transform";

import { buildTable, toCellContent } from "./buildTable";
import { isTable, tableDepth } from "./tableRole";
import { inCell } from "./tableSelection";
import {
  codeText,
  containsTable,
  fitsCell,
  type Grid,
  hasLineEnding,
  literalText,
  pasteGrid,
  tableBetweenBlanks,
  textFromCell,
  toGrid,
  unwrap,
} from "./tableSlice";

// Inserts what was dropped at a position, after a moved source is deleted.
// Returns false when there's nothing to insert or no place for it.
type Insert = (tr: Transaction, pos: number) => boolean;

// Where whole blocks fit: beside the table or the textblock that the position is
// in, or at the position when it's between blocks
export function besideBlock(slice: Slice): Insert {
  const { content, openEnd, openStart } = tableBetweenBlanks(slice) ?? slice;
  // ProseMirror would take an open start out of its list or quote
  const blocks = new Slice(
    closeEdge(closeEdge(content, openStart, "start"), openEnd, "end"),
    0,
    0,
  );
  return (tr, pos) => {
    const beside = dropPoint(tr.doc, pos, blocks);
    return beside !== null && insertSlice(tr, beside, blocks);
  };
}

// ProseMirror would insert dropped cells between those of the table, for
// normalisation to cut the ones sticking out, and split the table around content
// that doesn't fit in a cell. Whole nodes are left to it, as it drops them beside
// the table.
export function handleTableDrop(
  view: EditorView,
  event: DragEvent,
  slice: Slice,
  moved: boolean,
): boolean {
  // The node isn't in the types. It's set when it's not the selection that's
  // dragged.
  const dragging = view.dragging as { node?: NodeSelection } | null;
  const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
  if (coords === null || slice.size === 0) {
    return false;
  }
  const $drop = view.state.doc.resolve(coords.pos);
  const $pos = nearestCellText($drop);
  const source = dragging?.node ?? view.state.selection;
  const inTable = tableDepth($pos) !== null;
  if (
    moved &&
    (inTable || containsTable(slice.content)) &&
    source.ranges.some(
      ({ $from, $to }) => $pos.pos >= $from.pos && $pos.pos <= $to.pos,
    )
  ) {
    return true;
  }
  const insert = inTable
    ? intoCell(
        cellsAsParagraphs(slice),
        view.state.schema,
        $pos === $drop,
        dragging === null
          ? literalText(view.state.schema, event.dataTransfer, $pos.marks())
          : null,
      )
    : outsideTables(slice, $pos);
  if (insert === null) {
    return false;
  }
  const { tr } = view.state;
  if (moved) {
    source.replace(tr);
  }
  if (insert(tr, tr.mapping.map($pos.pos))) {
    view.focus();
    view.dispatch(tr.setMeta("uiEvent", "drop"));
  }
  return true;
}

// Whether there's something in it, such as an image or a horizontal rule, that
// turning it into text would lose
export function losesContentAsText(content: Fragment): boolean {
  return hasLeaf(content, isTextless);
}

// Content from outside the editor is parsed for where it's dropped, so in a row,
// a table with a single cell is only that cell, or several if it has line breaks.
// Dropped in a cell, the same content is parsed as paragraphs.
function cellsAsParagraphs(slice: Slice): Slice {
  const { content } = slice;
  if (!content.content.some(isCell)) {
    return slice;
  }
  return Slice.maxOpen(
    Fragment.from(
      content.content.map((node) =>
        isCell(node)
          ? node.type.schema.nodes["paragraph"].create(null, node.content)
          : node,
      ),
    ),
    false,
  );
}

// Leaves out what is empty because the selection only touched it
function closeEdge(
  content: Fragment,
  open: number,
  edge: "end" | "start",
): Fragment {
  const index = edge === "start" ? 0 : content.childCount - 1;
  const node = content.maybeChild(index);
  if (open === 0 || node === null || isTable(node)) {
    return content;
  }
  const closed = node.isTextblock
    ? node.content
    : closeEdge(node.content, open - 1, edge);
  if (closed.size === 0) {
    return Fragment.from(content.content.filter((_child, at) => at !== index));
  }
  // A task list item cut in a list inside it is left without its paragraph
  const missing = node.type.contentMatch.fillBefore(closed);
  return content.replaceChild(
    index,
    node.copy(missing?.append(closed) ?? closed),
  );
}

function hasLeaf(
  content: Fragment,
  test: (node: ProseMirrorNode) => boolean,
): boolean {
  return content.content.some((node) =>
    node.isLeaf ? test(node) : hasLeaf(node.content, test),
  );
}

function hasTextblock(content: Fragment): boolean {
  return content.content.some(
    (node) => node.isTextblock || hasTextblock(node.content),
  );
}

// The slice is closed even when what was dragged was only a part of its nodes, so
// whether that was a whole node is passed separately
function insertSlice(
  tr: Transaction,
  at: number,
  slice: Slice,
  isWholeNode = false,
): boolean {
  const steps = tr.steps.length;
  // Content that doesn't fit at the position can go in beside it
  tr.replaceRange(at, at, slice);
  if (tr.steps.length === steps) {
    return false;
  }
  let [pos, end] = [at, at];
  tr.mapping.maps[tr.steps.length - 1].forEach((_from, _to, from, to) => {
    [pos, end] = [from, to];
  });
  const [$pos, $end] = [tr.doc.resolve(pos), tr.doc.resolve(end)];
  const { childCount, firstChild } = slice.content;
  const selectsNode =
    childCount === 1 &&
    firstChild !== null &&
    (isTable(firstChild) || isWholeNode);
  // A text selection would move to text beside blocks without any. No selection
  // covers several of them, so the last one is selected.
  const isTextlessBlocks =
    !$pos.parent.inlineContent && !hasTextblock(slice.content);
  const node = selectsNode || isTextlessBlocks ? $end.nodeBefore : null;
  // As ProseMirror does for a node dropped as a whole
  tr.setSelection(
    node !== null && NodeSelection.isSelectable(node)
      ? NodeSelection.create(tr.doc, end - node.nodeSize)
      : TextSelection.between($pos, $end),
  );
  return true;
}

// Null when ProseMirror's own handling is right. It's given the position the
// drop was at, so not when that was moved into a cell.
function intoCell(
  slice: Slice,
  schema: Schema,
  isExact: boolean,
  literal: Fragment | null,
): Insert | null {
  const isClosed = isWholeNodes(slice);
  // Text from a cell comes wrapped in everything around its table
  const content = isClosed
    ? slice.content
    : (textFromCell(slice)?.content ?? unwrap(slice));
  if (
    literal !== null &&
    !containsTable(slice.content) &&
    !fitsCell(schema, content)
  ) {
    return (tr, pos) => insertSlice(tr, pos, new Slice(literal, 0, 0));
  }
  if (isClosed && !fitsCell(schema, content)) {
    return null;
  }
  if (
    containsTable(content) ||
    // Block HTML has text, but would be escaped in a cell
    hasLeaf(
      content,
      (node) =>
        !fitsCell(schema, Fragment.from(node)) &&
        (node.isBlock || isTextless(node)),
    )
  ) {
    return besideBlock(slice);
  }
  if (isExact && fitsCell(schema, unwrap(slice)) && !hasLineEnding(content)) {
    return null;
  }
  const grid = toGrid(content);
  if (grid !== null) {
    return (tr, pos): boolean => {
      const rect = inCell(tr.setSelection(TextSelection.create(tr.doc, pos)));
      if (rect === null) {
        return false;
      }
      pasteGrid(tr, rect, grid);
      return true;
    };
  }
  const flat = new Slice(toCellContent(schema, content), 0, 0);
  return (tr, pos) => insertSlice(tr, pos, flat, isClosed);
}

function intoCode(slice: Slice, schema: Schema): Insert {
  if (losesContentAsText(slice.content)) {
    return besideBlock(slice);
  }
  return (tr, pos) => {
    const $pos = tr.doc.resolve(pos);
    const text = codeText(slice.content, $pos, $pos);
    return (
      text !== "" &&
      insertSlice(tr, pos, new Slice(Fragment.from(schema.text(text)), 0, 0))
    );
  };
}

function isCell(node: ProseMirrorNode): boolean {
  const role = node.type.spec["tableRole"] as string | undefined;
  return role === "cell" || role === "header_cell";
}

function isSingleCell(grid: Grid): boolean {
  return grid.length === 1 && grid[0].length === 1;
}

// A hard break only separates text
function isTextless(node: ProseMirrorNode): boolean {
  return node.textContent === "" && node.type.name !== "hard_break";
}

function isWholeNodes({ openEnd, openStart }: Slice): boolean {
  return openStart === 0 && openEnd === 0;
}

// Between the cells or rows of a table, the text of the cell after the position,
// or of the last one before it
function nearestCellText($pos: ResolvedPos): ResolvedPos {
  return tableDepth($pos) === null || $pos.parent.inlineContent
    ? $pos
    : Selection.near($pos, $pos.nodeAfter === null ? -1 : 1).$head;
}

// Null when ProseMirror's own handling is right
function outsideTables(slice: Slice, $pos: ResolvedPos): Insert | null {
  if (isWholeNodes(slice)) {
    return null;
  }
  const { schema } = $pos.doc.type;
  const grid = toGrid(unwrap(slice));
  const inline =
    grid !== null && isSingleCell(grid)
      ? grid[0][0].content
      : textFromCell(slice)?.content;
  const isCode = $pos.parent.type.spec.code === true;
  if (inline !== undefined) {
    // Text from a cell is wrapped in the table, which ProseMirror would keep
    // between blocks, and around an image in code
    const paragraph = Fragment.from(
      schema.nodes["paragraph"].create(null, toCellContent(schema, inline)),
    );
    if (isCode) {
      return intoCode(new Slice(paragraph, 0, 0), schema);
    }
    return grid === null && $pos.parent.inlineContent
      ? null
      : (tr, pos): boolean =>
          paragraph.size > 2 &&
          insertSlice(tr, pos, new Slice(paragraph, 1, 1));
  }
  if (grid !== null) {
    const table = new Slice(
      Fragment.from(buildTable(schema, grid, grid[0].length)),
      0,
      0,
    );
    return isCode ? intoCode(table, schema) : besideBlock(table);
  }
  return isCode && containsTable(slice.content)
    ? intoCode(slice, schema)
    : null;
}
