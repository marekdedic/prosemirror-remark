import type { EditorView } from "prosemirror-view";

import {
  DOMParser,
  type Fragment,
  type ParseOptions,
  type Node as ProseMirrorNode,
  type ResolvedPos,
  type Schema,
} from "prosemirror-model";
import { Plugin, type PluginView } from "prosemirror-state";

import { runInMicrotask } from "../utils/runInMicrotask";
import { isTable, tableDepth } from "./tableRole";

const ignoringViews = new WeakSet<EditorView>();

interface ChangeRange {
  end: number;
  parsedEnd: number;
  start: number;
}

class TableDOMParser extends DOMParser {
  private readonly viewOf: (dom: Node) => EditorView | undefined;

  public constructor(
    schema: Schema,
    viewOf: (dom: Node) => EditorView | undefined,
  ) {
    super(schema, DOMParser.fromSchema(schema).rules);
    this.viewOf = viewOf;
  }

  public override parse(
    dom: Node,
    options: ParseOptions = {},
  ): ProseMirrorNode {
    const parsed = super.parse(dom, options);
    const { context, topNode } = options;
    // Inside a cell, ProseMirror replaces only content of that cell
    if (
      context === undefined ||
      topNode === undefined ||
      cellStart(context) !== null
    ) {
      return parsed;
    }
    const view = this.viewOf(dom);
    if (view === undefined) {
      return parsed;
    }
    // With a positive bias, the position comes from the node after the range,
    // which the change didn't touch
    const to =
      options.to === undefined || options.to >= dom.childNodes.length
        ? context.end()
        : view.posAtDOM(dom, options.to, 1);
    const original = topNode.content.cut(
      context.pos - context.start(),
      to - context.start(),
    );
    if (isSafeChange(context, original, parsed)) {
      return parsed;
    }
    for (const position of options.findPositions ?? []) {
      delete position.pos;
    }
    // ProseMirror sends the keys it takes the change for synchronously, after
    // parsing, and then redraws the DOM, which updates plugin views
    ignoringViews.add(view);
    runInMicrotask(() => {
      ignoringViews.delete(view);
    });
    return topNode.type.create(topNode.attrs, original, topNode.marks);
  }
}

// An editor nested in another one's node view can share its plugins
export function innermostView(
  views: Iterable<EditorView>,
  dom: Node,
): EditorView | undefined {
  const containing = [...views].filter((view) => view.dom.contains(dom));
  return containing.find((view) =>
    containing.every((other) => other === view || other.dom.contains(view.dom)),
  );
}

// True while ProseMirror reads a DOM change that was ignored, when it may still
// take the change for `Enter` or `Backspace`, as on Android when the DOM gained
// a block element. Before a real key, ProseMirror reads pending changes in the
// same task, so this is set then too.
export function isIgnoringDOMChange(view: EditorView): boolean {
  return ignoringViews.has(view);
}

// Cells are isolating, but a keyboard can change the DOM without a key event
// (deleting a word, autocorrect, a composition), merging, splitting or changing
// several cells. ProseMirror reads such changes through the `domParser` prop,
// passing the position it reads from as `context`, and would apply them or take
// them for `Enter` or `Backspace`. A change that isn't within one cell and
// has an end in a table is parsed as the content it replaces, so ProseMirror
// sees no change and redraws the DOM.
export function tableDOMChangePlugin(schema: Schema): Plugin {
  const views = new Set<EditorView>();
  const domParser = new TableDOMParser(schema, (dom) =>
    innermostView(views, dom),
  );
  return new Plugin({
    props: { domParser },
    view: (view): PluginView => {
      views.add(view);
      return {
        destroy: (): void => {
          views.delete(view);
        },
        update: (): void => {
          ignoringViews.delete(view);
        },
      };
    },
  });
}

function cellStart($pos: ResolvedPos): number | null {
  for (let depth = $pos.depth; depth > 0; depth--) {
    if (isCell($pos.node(depth))) {
      return $pos.start(depth);
    }
  }
  return null;
}

function changeRange(original: Fragment, parsed: Fragment): ChangeRange | null {
  const start = original.findDiffStart(parsed);
  const ends = original.findDiffEnd(parsed);
  if (start === null || ends === null) {
    return null;
  }
  let { a: end, b: parsedEnd } = ends;
  // Repeated content can make the ends found from the back overlap the start
  if (end < start) {
    parsedEnd += start - end;
    end = start;
  }
  if (parsedEnd < start) {
    end += start - parsedEnd;
    parsedEnd = start;
  }
  return { end, parsedEnd, start };
}

// Unlike `findDiffStart` and `findDiffEnd`, doesn't descend into children, so a
// removed table isn't compared with the table next to it
function childRange(original: Fragment, parsed: Fragment): ChangeRange | null {
  let index = 0;
  let start = 0;
  while (
    index < original.childCount &&
    index < parsed.childCount &&
    original.child(index).eq(parsed.child(index))
  ) {
    start += original.child(index).nodeSize;
    index++;
  }
  if (index === original.childCount && index === parsed.childCount) {
    return null;
  }
  let originalIndex = original.childCount;
  let parsedIndex = parsed.childCount;
  let end = original.size;
  let parsedEnd = parsed.size;
  while (
    originalIndex > index &&
    parsedIndex > index &&
    original.child(originalIndex - 1).eq(parsed.child(parsedIndex - 1))
  ) {
    originalIndex--;
    parsedIndex--;
    end -= original.child(originalIndex).nodeSize;
    parsedEnd -= parsed.child(parsedIndex).nodeSize;
  }
  return { end, parsedEnd, start };
}

function isCell(node: ProseMirrorNode): boolean {
  const role: unknown = node.type.spec["tableRole"];
  return role === "cell" || role === "header_cell";
}

function isInOneCell($from: ResolvedPos, $to: ResolvedPos): boolean {
  const start = cellStart($from);
  return start !== null && start === cellStart($to);
}

// `context` is where `original` starts in the document, `parsed` is a node of
// the type of its parent with what the DOM holds in its place. Whole tables
// inside the change are removed or added as a whole, as by `deleteSelection`.
function isSafeChange(
  context: ResolvedPos,
  original: Fragment,
  parsed: ProseMirrorNode,
): boolean {
  const range = changeRange(original, parsed.content);
  if (range === null) {
    return true;
  }
  const $from = context.doc.resolve(context.pos + range.start);
  const $to = context.doc.resolve(context.pos + range.end);
  const $parsedFrom = parsed.resolve(range.start);
  const $parsedTo = parsed.resolve(range.parsedEnd);
  const endsInTable =
    tableDepth(context) !== null ||
    [$from, $to, $parsedFrom, $parsedTo].some(
      ($pos) => tableDepth($pos) !== null,
    );
  return (
    !endsInTable ||
    (isInOneCell($from, $to) && isInOneCell($parsedFrom, $parsedTo)) ||
    removesWholeTables(context, original, parsed)
  );
}

// A change across a table's edge would replace the table with a changed one, so
// only removing tables is let through
function removesWholeTables(
  context: ResolvedPos,
  original: Fragment,
  parsed: ProseMirrorNode,
): boolean {
  const range = childRange(original, parsed.content);
  if (tableDepth(context) !== null || range === null) {
    return false;
  }
  let addsTable = false;
  parsed.nodesBetween(range.start, range.parsedEnd, (node) => {
    addsTable ||= isTable(node);
    return !addsTable;
  });
  return !addsTable;
}
