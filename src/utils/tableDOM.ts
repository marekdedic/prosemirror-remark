import type { AlignType } from "mdast";

import {
  DOMParser,
  Fragment,
  type ParseRule,
  type Node as ProseMirrorNode,
  type Schema,
  type TagParseRule,
} from "prosemirror-model";

import { buildTable, type TableCellSource, toCellContent } from "./buildTable";
import { isTableAlign } from "./tableAlign";

// Bounds what a pasted `colspan` can make a row grow to
const maxSplitWidth = 100;

const copiedRoots = new WeakMap<Node, boolean>();

const tableParseRule: TagParseRule = {
  getAttrs: (dom) => rowsWithCells(dom as HTMLTableElement).length > 0 && null,
  getContent: (dom, schema) =>
    parseTable(dom as HTMLTableElement, schema).content,
  tag: "table",
};

const captionedTableParseRule: TagParseRule = {
  getAttrs: (dom) => {
    const table = dom as HTMLTableElement;
    return (
      rowsWithCells(table).length > 0 &&
      table.caption !== null &&
      (/\S/u.test(table.caption.textContent) ||
        table.caption.querySelector("img") !== null) &&
      null
    );
  },
  // A rule can only make one node, but the parser closes the paragraph to
  // place the table after it
  getContent: (dom, schema) => {
    const table = dom as HTMLTableElement;
    const caption =
      table.caption === null
        ? Fragment.empty
        : toCellContent(schema, parseInline(table.caption, schema));
    return caption.addToEnd(parseTable(table, schema));
  },
  node: "paragraph",
  tag: "table",
};

export const tableParseRules: ReadonlyArray<TagParseRule> = [
  // Pasted into a cell, a table is only its cells
  { ...tableParseRule, context: "table_header/|table_cell/" },
  captionedTableParseRule,
  tableParseRule,
];

// Rows and cells without a table, which is how ProseMirror copies a part of one

export const tableHeaderRowParseRule: TagParseRule = {
  getAttrs: (dom) => {
    const cells = Array.from((dom as HTMLTableRowElement).cells);
    return cells.length > 0 && cells.every(isHeaderCell) && null;
  },
  getContent: (dom, schema) =>
    Fragment.from(
      cellSources(dom as HTMLTableRowElement, schema).map(
        ({ align, content }) =>
          schema.nodes["table_header"].create(
            { align },
            toCellContent(schema, content),
          ),
      ),
    ),
  tag: "tr",
};

export const tableRowParseRule: TagParseRule = {
  getAttrs: (dom) => (dom as HTMLTableRowElement).cells.length > 0 && null,
  getContent: (dom, schema) =>
    Fragment.from(
      cellSources(dom as HTMLTableRowElement, schema).map(({ content }) =>
        schema.nodes["table_cell"].create(null, toCellContent(schema, content)),
      ),
    ),
  tag: "tr",
};

export const tableHeaderParseRule: TagParseRule = {
  getAttrs: (dom) => ({ align: cellAlign(dom) }),
  getContent: (dom, schema) =>
    toCellContent(schema, parseInline(dom as HTMLElement, schema)),
  tag: "th",
};

export const tableCellParseRule: TagParseRule = {
  getContent: (dom, schema) =>
    toCellContent(schema, parseInline(dom as HTMLElement, schema)),
  tag: "td",
};

function cellAlign(cell: HTMLElement): AlignType {
  return (
    [cell.getAttribute("align"), cell.style.textAlign]
      .map((value) => value?.toLowerCase() ?? null)
      .find((value) => value !== null && isTableAlign(value)) ?? null
  );
}

function cellSources(
  row: HTMLTableRowElement,
  schema: Schema,
): Array<TableCellSource> {
  const sources: Array<TableCellSource> = [];
  for (const cell of Array.from(row.cells)) {
    sources.push({
      align: cellAlign(cell),
      content: parseInline(cell, schema),
    });
    for (let i = 1; i < cell.colSpan && sources.length < maxSplitWidth; i++) {
      sources.push({ content: Fragment.empty });
    }
  }
  return sources;
}

// ProseMirror keeps the whitespace of what it copied itself, but doesn't tell
// `getContent` about it. Cached, since it searches everything that was pasted
// and each cell asks for it. Every paste has a root of its own.
function isCopiedByProseMirror(element: HTMLElement): boolean {
  const root = element.getRootNode() as Node & ParentNode;
  let copied = copiedRoots.get(root);
  if (copied === undefined) {
    copied = root.querySelector("[data-pm-slice]") !== null;
    copiedRoots.set(root, copied);
  }
  return copied;
}

// No instanceof check: the DOM may come from another window
function isHeaderCell(cell: HTMLElement): boolean {
  return cell.tagName.toLowerCase() === "th";
}

// A copy of the element as far as marks are concerned: its style, or itself if
// it's a mark. Null if it has no marks.
function markWrapper(
  element: HTMLElement,
  rules: ReadonlyArray<ParseRule>,
): HTMLElement | null {
  if (rules.some(({ tag }) => tag !== undefined && element.matches(tag))) {
    return element.cloneNode() as HTMLElement;
  }
  const wrapper = element.ownerDocument.createElement("span");
  for (const rule of rules) {
    const property = "style" in rule ? rule.style.split("=")[0] : undefined;
    // Header cells are bold anyway
    if (
      property !== undefined &&
      !(property === "font-weight" && isHeaderCell(element))
    ) {
      wrapper.style.setProperty(
        property,
        element.style.getPropertyValue(property),
      );
    }
  }
  return wrapper.style.length > 0 ? wrapper : null;
}

function parseInline(element: HTMLElement, schema: Schema): Fragment {
  return DOMParser.fromSchema(schema).parseSlice(withMarks(element, schema), {
    preserveWhitespace: isCopiedByProseMirror(element),
  }).content;
}

function parseTable(table: HTMLTableElement, schema: Schema): ProseMirrorNode {
  const rows = rowsWithCells(table).map((row) => cellSources(row, schema));
  return buildTable(schema, rows, Math.max(...rows.map((row) => row.length)));
}

// `rows` leaves out the rows of nested tables and has those of the `thead`
// first
function rowsWithCells(table: HTMLTableElement): Array<HTMLTableRowElement> {
  return Array.from(table.rows).filter((row) => row.cells.length > 0);
}

// The element's content in copies of everything around it that gives it marks,
// since `parseSlice` only looks at what's inside an element
function withMarks(element: HTMLElement, schema: Schema): HTMLElement {
  const rules: Array<ParseRule> = [];
  for (const { spec } of Object.values(schema.marks)) {
    rules.push(...(spec.parseDOM ?? []));
  }
  const root = element.ownerDocument.createElement("div");
  root.append(...element.cloneNode(true).childNodes);
  for (
    let ancestor: HTMLElement | null = element;
    ancestor !== null;
    ancestor = ancestor.parentElement
  ) {
    const wrapper = markWrapper(ancestor, rules);
    if (wrapper !== null) {
      wrapper.append(...root.childNodes);
      root.append(wrapper);
    }
  }
  return root;
}
