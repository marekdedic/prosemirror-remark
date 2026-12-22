import { Fragment, type ResolvedPos, Slice } from "prosemirror-model";

import { buildTable } from "./buildTable";
import { isCodeMarkType } from "./hasCodeMark";
import { lineEndingGlobal } from "./lineEnding";
import { tableDepth } from "./tableRole";

// With a tab after them, these make a list in Markdown, or in the plain text
// that word processors copy
const listMarker = /^\s*(?:[*+\-•‣▪◦]|\d+[).])$/u;

// Spreadsheets quote cells with a line ending or a tab in them
const quotedCell = /"(?<content>[^"]*(?:""[^"]*)*)"(?=[\t\n]|$)/uy;
const plainCell = /[^\t\n]*/uy;

// Reads tab-separated text, such as cells copied from a spreadsheet as plain
// text, as a table, or, for a single line pasted into a table, as a row. Null
// when the text is something else.
export function parseTabSeparated(
  text: string,
  $context: ResolvedPos,
  isPlain: boolean,
): Slice | null {
  const inTable = tableDepth($context) !== null;
  if (
    (isPlain && !inTable) ||
    $context.marks().some(({ type }) => isCodeMarkType(type))
  ) {
    return null;
  }
  const rows = tabSeparatedRows(text);
  if (rows === null || (rows.length === 1 && !inTable)) {
    return null;
  }
  const { schema } = $context.doc.type;
  const cells = rows.map((row) =>
    row.map((cell) => ({
      content: cell === "" ? Fragment.empty : Fragment.from(schema.text(cell)),
    })),
  );
  return new Slice(
    Fragment.from(
      cells.length === 1
        ? schema.nodes["table_row"].create(
            null,
            cells[0].map(({ content }) =>
              schema.nodes["table_cell"].create(null, content),
            ),
          )
        : buildTable(schema, cells, cells[0].length),
    ),
    0,
    0,
  );
}

function matchAt(
  pattern: RegExp,
  text: string,
  pos: number,
): RegExpExecArray | null {
  pattern.lastIndex = pos;
  return pattern.exec(text);
}

function splitCells(text: string): Array<Array<string>> {
  const rows: Array<Array<string>> = [[]];
  let pos = 0;
  for (;;) {
    const quoted = matchAt(quotedCell, text, pos);
    const content = quoted?.groups?.["content"] ?? "";
    const isQuoted = quoted !== null && /[\t\n]/u.test(content);
    const raw = isQuoted
      ? quoted[0]
      : (matchAt(plainCell, text, pos)?.[0] ?? "");
    rows[rows.length - 1].push(
      (isQuoted ? content.replace(/""/gu, '"') : raw)
        .replace(/\n/gu, " ")
        .trim(),
    );
    pos += raw.length;
    if (pos >= text.length) {
      return rows;
    }
    if (text[pos] === "\n") {
      rows.push([]);
    }
    pos++;
  }
}

function tabSeparatedRows(text: string): Array<Array<string>> | null {
  const source = text.replace(lineEndingGlobal, "\n").replace(/\n$/u, "");
  const lines = source.split("\n");
  if (
    !source.includes("\t") ||
    // Indented text
    lines.every((line) => line.startsWith("\t")) ||
    // A Markdown table
    lines.every((line) => line.includes("|"))
  ) {
    return null;
  }
  const rows = splitCells(source);
  const width = rows[0].length;
  return width > 1 &&
    rows.every((row) => row.length === width) &&
    !rows.every(([first]) => listMarker.test(first))
    ? rows
    : null;
}
