import type {
  Mark,
  MarkType,
  Node as ProseMirrorNode,
} from "prosemirror-model";

import { InputRule } from "prosemirror-inputrules";
import {
  type EditorState,
  TextSelection,
  type Transaction,
} from "prosemirror-state";

import { includesCodeMark } from "./hasCodeMark";
import { maskCodeMarks, maskEscapes } from "./maskText";
import { maskTypedCode } from "./typedCode";

type CharacterKind = "other" | "punctuation" | "whitespace";

interface DelimiterMatch {
  closing: number;
  markType: MarkType;
  opening: number;
  size: number;
}

interface DelimiterRun {
  canClose: boolean;
  canOpen: boolean;
  // Before any of the delimiters were matched
  length: number;
  size: number;
  start: number;
}

interface DelimiterSyntax {
  delimiter: "_" | "*" | "~";
  // The names of the marks made by one and by two delimiters. The schema may lack
  // them, delimiters that would make a missing one stay text.
  markNames: readonly [string, string];
}

// Marks text between delimiters once the character after the closing ones is typed,
// as CommonMark and GFM specify it. One rule handles all marks of a delimiter, as a
// run can close several of them. Escaped delimiters and those in inline code, even
// if still being typed, don't count.
export function delimiterInputRule(syntax: DelimiterSyntax): InputRule {
  return new InputRule(
    /^[\s\S]+$/u,
    (state, { 0: text }, start, end, typed) => {
      const from = start + text.length - typed.length;
      const $from = state.doc.resolve(from);
      const $end = state.doc.resolve(end);
      if (!$from.sameParent($end)) {
        return null;
      }
      const typingMarks =
        state.storedMarks ??
        (from < end ? ($from.marksAcross($end) ?? []) : $end.marks());
      const matches = findMatches(
        state,
        syntax,
        text,
        start,
        from,
        typingMarks,
      );
      return matches.length === 0
        ? null
        : applyMatches(state, matches, from, end, typed, typingMarks);
    },
  );
}

function applyMatches(
  state: EditorState,
  matches: ReadonlyArray<DelimiterMatch>,
  from: number,
  end: number,
  typed: string,
  typingMarks: ReadonlyArray<Mark>,
): Transaction | null {
  const marksAfter = matches.reduce<ReadonlyArray<Mark>>(
    (marks, { markType }) => markType.removeFromSet(marks),
    typingMarks,
  );
  // Enter splits the block after the rule has run
  const inserted = typed.replace(/\n$/u, "");
  const tr = state.tr.delete(from, end);
  if (inserted !== "") {
    tr.insert(from, state.schema.text(inserted, marksAfter));
  }
  for (const { closing, markType, opening, size } of matches) {
    if (!markApplies(tr.doc, opening + size, closing, markType.create())) {
      return null;
    }
    tr.addMark(opening + size, closing, markType.create());
  }
  const deletions: Array<{ from: number; to: number }> = [];
  for (const { closing, opening, size } of matches) {
    deletions.push(
      { from: opening, to: opening + size },
      { from: closing, to: closing + size },
    );
  }
  deletions.sort((a, b) => b.from - a.from);
  for (const deletion of deletions) {
    tr.delete(deletion.from, deletion.to);
  }
  const cursor =
    from +
    inserted.length -
    deletions.reduce((sum, deletion) => sum + deletion.to - deletion.from, 0);
  return tr
    .setSelection(TextSelection.create(tr.doc, cursor))
    .setStoredMarks(marksAfter);
}

function canMatch(
  delimiter: DelimiterSyntax["delimiter"],
  opener: DelimiterRun,
  closer: DelimiterRun,
): boolean {
  if (!opener.canOpen) {
    return false;
  }
  if (delimiter === "~") {
    return opener.size === closer.size && closer.size <= 2;
  }
  return !(
    (opener.canClose || closer.canOpen) &&
    closer.length % 3 !== 0 &&
    (opener.length + closer.length) % 3 === 0
  );
}

function characterKind(text: string, offset: number): CharacterKind {
  // The offset may be of the second half of a surrogate pair
  const character =
    /[\ud800-\udbff]/u.test(text.charAt(offset - 1)) &&
    /[\udc00-\udfff]/u.test(text.charAt(offset))
      ? text.slice(offset - 1, offset + 1)
      : String.fromCodePoint(text.codePointAt(offset) ?? 0x20);
  if (/\s/u.test(character)) {
    return "whitespace";
  }
  return /[\p{P}\p{S}]/u.test(character) ? "punctuation" : "other";
}

function findMatches(
  { doc, schema }: EditorState,
  { delimiter, markNames }: DelimiterSyntax,
  text: string,
  start: number,
  from: number,
  typingMarks: ReadonlyArray<Mark>,
): Array<DelimiterMatch> {
  const masked = maskEscapes(
    maskTypedCode(schema, maskCodeMarks(doc, text, start, from)),
  );
  const following = Array.from(masked).pop() ?? "";
  const runsEnd = masked.length - following.length;
  if (following === delimiter || masked[runsEnd - 1] !== delimiter) {
    return [];
  }
  // Delimiters typed into inline code are its content
  if (includesCodeMark(typingMarks) && start + runsEnd > from) {
    return [];
  }

  const marksAt = (offset: number): ReadonlyArray<Mark> =>
    start + offset < from
      ? (doc.nodeAt(start + offset)?.marks ?? [])
      : typingMarks;
  const marksBetween = (a: number, b: number): Array<Mark> => [
    ...marksAt(a).filter((mark) => !mark.isInSet(marksAt(b))),
    ...marksAt(b).filter((mark) => !mark.isInSet(marksAt(a))),
  ];
  const kindAt = (offset: number, runOffset: number): CharacterKind => {
    // The syntax of other marks stands between them and the delimiters. For a mark of
    // these delimiters it was most likely part of the same run.
    if (
      marksBetween(offset, runOffset).some(
        ({ type }) => !markNames.includes(type.name),
      )
    ) {
      return "punctuation";
    }
    if (
      start + offset < from &&
      doc.nodeAt(start + offset)?.type.name === "hard_break"
    ) {
      return "whitespace";
    }
    return characterKind(masked, offset);
  };

  const runs: Array<DelimiterRun> = [];
  for (let index = 0, runStart = 0; index < runsEnd; index++) {
    if (masked[index] !== delimiter) {
      runStart = index + 1;
    } else if (
      masked[index + 1] !== delimiter ||
      (index + 1 < runsEnd && marksBetween(index, index + 1).length > 0)
    ) {
      const length = index + 1 - runStart;
      runs.push({
        ...flanking(
          delimiter,
          runStart === 0 ? "whitespace" : kindAt(runStart - 1, runStart),
          kindAt(index + 1, index),
        ),
        length,
        size: length,
        start: runStart,
      });
      runStart = index + 1;
    }
  }
  const closer = runs.pop();
  if (closer?.canClose !== true) {
    return [];
  }

  const matches: Array<DelimiterMatch> = [];
  while (closer.size > 0) {
    const opener = runs.pop();
    if (opener === undefined) {
      break;
    }
    // Like prosemirror-inputrules, skips a match that starts in the typed text
    if (
      start + opener.start > from ||
      !canMatch(delimiter, opener, closer) ||
      !marksReach(doc, start + opener.start + opener.size - 1, from)
    ) {
      continue;
    }
    const size = Math.min(opener.size, closer.size, 2);
    const markType = schema.marks[markNames[size - 1]] as MarkType | undefined;
    if (markType === undefined) {
      break;
    }
    opener.size -= size;
    matches.push({
      closing: start + closer.start,
      markType,
      opening: start + opener.start + opener.size,
      size,
    });
    closer.start += size;
    closer.size -= size;
    if (opener.size > 0) {
      runs.push(opener);
    }
  }
  return matches;
}

function flanking(
  delimiter: DelimiterSyntax["delimiter"],
  before: CharacterKind,
  after: CharacterKind,
): Pick<DelimiterRun, "canClose" | "canOpen"> {
  const left =
    after === "other" || (after === "punctuation" && before !== "other");
  const right =
    before === "other" || (before === "punctuation" && after !== "other");
  return delimiter === "_"
    ? {
        canClose: right && (!left || after !== "other"),
        canOpen: left && (!right || before !== "other"),
      }
    : { canClose: right, canOpen: left };
}

function markApplies(
  doc: ProseMirrorNode,
  from: number,
  to: number,
  mark: Mark,
): boolean {
  let applies = doc.resolve(from).parent.type.allowsMarkType(mark.type);
  doc.nodesBetween(from, to, (node) => {
    if (node.isInline && !mark.isInSet(mark.addToSet(node.marks))) {
      applies = false;
    }
  });
  return applies;
}

// An opening delimiter inside marked text can't be closed after its end. This also
// goes for one left as text when the marks around it were typed.
function marksReach(
  doc: ProseMirrorNode,
  opening: number,
  to: number,
): boolean {
  const marks = doc.nodeAt(opening)?.marks ?? [];
  let reach = true;
  if (marks.length > 0 && opening < to) {
    doc.nodesBetween(opening, to, (node) => {
      if (node.isInline && !marks.every((mark) => mark.isInSet(node.marks))) {
        reach = false;
      }
    });
  }
  return reach;
}
