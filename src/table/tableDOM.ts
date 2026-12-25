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

// Copies of tables from inside cells, whose rows only become text
const nestedTables = new WeakSet<Node>();

const tableParseRule: TagParseRule = {
  getAttrs: (dom) => isParsedAsTable(dom as HTMLTableElement) && null,
  getContent: (dom, schema) =>
    parseTable(dom as HTMLTableElement, schema).content,
  tag: "table",
};

const captionedTableParseRule: TagParseRule = {
  getAttrs: (dom) => {
    const table = dom as HTMLTableElement;
    return isParsedAsTable(table) && hasCaption(table) && null;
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

// Content dropped between cells is parsed in their row. What an unwrapped table
// has in it is parsed in the paragraph that the table is.
const cellContext = [
  "table_header",
  "table_cell",
  "table_header_row",
  "table_row",
]
  .map((parent) => `${parent}/|${parent}/paragraph/`)
  .join("|");

// Pasted into a cell or dropped beside one, text in an element without a rule
// would be put in cells of its own, split at hard breaks
const blockInCellParseRules: ReadonlyArray<TagParseRule> = [
  {
    context: cellContext,
    node: "paragraph",
    tag: "address, article, aside, dd, div, dt, figcaption, figure, footer, header, main, section",
  },
  {
    context: cellContext,
    getAttrs: (dom) => isUnwrapped(dom as HTMLTableElement) && null,
    node: "paragraph",
    tag: "table",
  },
];

export const tableParseRules: ReadonlyArray<TagParseRule> = [
  ...blockInCellParseRules,
  // Pasted into a cell, a table is only its cells. In the body, its first row
  // isn't a header.
  {
    ...tableParseRule,
    context: "table_cell/",
    getContent: (dom, schema): Fragment =>
      parseTable(dom as HTMLTableElement, schema, true).content,
  },
  { ...tableParseRule, context: "table_header/" },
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
  getAttrs: (dom) =>
    (dom as HTMLTableRowElement).cells.length > 0 &&
    !isInUnwrappedTable(dom) &&
    null,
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
  getAttrs: (dom) => !isInUnwrappedTable(dom) && null,
  getContent: (dom, schema) =>
    toCellContent(schema, parseInline(dom as HTMLElement, schema)),
  tag: "td",
};

// Word and Google Docs align the paragraphs in a cell, not the cell
function cellAlign(cell: HTMLElement): AlignType {
  const own = elementAlign(cell);
  if (own !== null) {
    return own;
  }
  const blocks = Array.from(
    cell.querySelectorAll<HTMLElement>("p, div, h1, h2, h3, h4, h5, h6"),
  ).filter(
    (block) =>
      block.closest("td, th") === cell && /\S/u.test(block.textContent),
  );
  return commonAlign(blocks.map(elementAlign));
}

function cellSource(
  cell: HTMLTableCellElement,
  schema: Schema,
): TableCellSource {
  return { align: cellAlign(cell), content: parseInline(cell, schema) };
}

function cellSources(
  row: HTMLTableRowElement,
  schema: Schema,
): Array<TableCellSource> {
  const sources: Array<TableCellSource> = [];
  for (const cell of Array.from(row.cells)) {
    sources.push(cellSource(cell, schema));
    for (let i = 1; i < cell.colSpan && sources.length < maxSplitWidth; i++) {
      sources.push({ content: Fragment.empty });
    }
  }
  return sources;
}

// The header cell's alignment, or the one that all the cells below it with any
// content have
function columnAlign(
  rows: ReadonlyArray<ReadonlyArray<TableCellSource>>,
  column: number,
): AlignType {
  const [header, ...body] = rows.map(
    (row) => row[column] as TableCellSource | undefined,
  );
  return (
    header?.align ??
    commonAlign(
      body
        .filter((cell) => cell !== undefined && hasContent(cell.content))
        .map((cell) => cell?.align ?? null),
    )
  );
}

function commonAlign(aligns: ReadonlyArray<AlignType>): AlignType {
  return aligns.length > 0 && aligns.every((align) => align === aligns[0])
    ? aligns[0]
    : null;
}

function elementAlign(element: HTMLElement): AlignType {
  return (
    [element.getAttribute("align"), element.style.textAlign]
      .map((value) => value?.toLowerCase() ?? null)
      .find((value) => value !== null && isTableAlign(value)) ?? null
  );
}

function hasCaption({ caption }: HTMLTableElement): boolean {
  return (
    caption !== null &&
    (/\S/u.test(caption.textContent) || caption.querySelector("img") !== null)
  );
}

function hasContent(content: Fragment): boolean {
  return content.content.some((node) => {
    if (node.isText) {
      return /\S/u.test(node.text ?? "");
    }
    return node.isLeaf
      ? node.type.name !== "hard_break"
      : hasContent(node.content);
  });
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

function isInUnwrappedTable(element: HTMLElement): boolean {
  const table = element.closest("table");
  return table !== null && isUnwrapped(table);
}

function isParsedAsTable(table: HTMLTableElement): boolean {
  return rowsWithCells(table).length > 0 && !isUnwrapped(table);
}

// A single cell copied from a spreadsheet, or a table that a page only uses for
// its layout, stands for its content. Our own tables always have a `th`.
function isUnwrapped(table: HTMLTableElement): boolean {
  const rows = rowsWithCells(table);
  return (
    rows.length === 1 &&
    rows[0].cells.length === 1 &&
    !isHeaderCell(rows[0].cells[0]) &&
    !hasCaption(table) &&
    !isCopiedByProseMirror(table)
  );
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

function parseTable(
  table: HTMLTableElement,
  schema: Schema,
  isIntoBody = false,
): ProseMirrorNode {
  const rows = tableSources(table, schema);
  const width = Math.max(...rows.map((row) => row.length));
  const keepsBold =
    isIntoBody || nestedTables.has(table) || isCopiedByProseMirror(table);
  const header = Array.from({ length: width }, (_, column) => {
    const source = rows[0][column] as TableCellSource | undefined;
    const content = toCellContent(schema, source?.content ?? Fragment.empty);
    return {
      align: columnAlign(rows, column),
      content: keepsBold ? content : withoutFullBold(content),
    };
  });
  return buildTable(schema, [header, ...rows.slice(1)], width);
}

// `rows` leaves out the rows of nested tables and has those of the `thead`
// first
function rowsWithCells(table: HTMLTableElement): Array<HTMLTableRowElement> {
  return Array.from(table.rows).filter((row) => row.cells.length > 0);
}

// Leaves the places that a `rowspan` covers in the rows below empty, so that
// their cells stay in their columns
function tableSources(
  table: HTMLTableElement,
  schema: Schema,
): Array<Array<TableCellSource>> {
  const result: Array<Array<TableCellSource>> = [];
  let section: Node | null = null;
  // How many more rows each column is covered in
  let covered: Array<number> = [];
  for (const row of Array.from(table.rows)) {
    if (row.parentNode !== section) {
      section = row.parentNode;
      covered = [];
    }
    const next = covered.map((count) => Math.max(count - 1, 0));
    const isCovered = (column: number): boolean =>
      column < covered.length && covered[column] > 0;
    const sources: Array<TableCellSource> = [];
    for (const cell of Array.from(row.cells)) {
      while (isCovered(sources.length)) {
        sources.push({ content: Fragment.empty });
      }
      // Zero means the rest of the section
      const rowSpan = cell.rowSpan === 0 ? Infinity : cell.rowSpan;
      for (
        let i = 0;
        i === 0 || (i < cell.colSpan && sources.length < maxSplitWidth);
        i++
      ) {
        while (next.length < sources.length) {
          next.push(0);
        }
        next[sources.length] = rowSpan - 1;
        sources.push(
          i === 0 ? cellSource(cell, schema) : { content: Fragment.empty },
        );
      }
    }
    covered = next;
    if (row.cells.length > 0) {
      result.push(sources);
    }
  }
  return result;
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
  for (const table of Array.from(root.querySelectorAll("table"))) {
    nestedTables.add(table);
  }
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

// Header cells are bold anyway, so what only made them look like a header is
// left out
function withoutFullBold(content: Fragment): Fragment {
  const isBold = ({ marks }: ProseMirrorNode): boolean =>
    marks.some((mark) => mark.type.name === "strong");
  return content.content.every(
    (node) => isBold(node) || (node.isText && !/\S/u.test(node.text ?? "")),
  )
    ? Fragment.from(
        content.content.map((node) =>
          node.mark(node.marks.filter((mark) => mark.type.name !== "strong")),
        ),
      )
    : content;
}
