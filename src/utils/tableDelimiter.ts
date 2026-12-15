// Whether a header cell with this text reads as a part of a delimiter row. If
// all of them do, a paragraph right before the table becomes its header.
export function isDelimiterCell(text: string): boolean {
  return /^:?-+:?$/u.test(text);
}
