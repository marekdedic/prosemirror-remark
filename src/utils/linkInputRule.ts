import type { PhrasingContent, Root, Text } from "mdast";
import type { EditorState, Transaction } from "prosemirror-state";
import type { Processor } from "unified";

import { InputRule } from "prosemirror-inputrules";
import {
  Mark,
  type MarkType,
  type Node as ProseMirrorNode,
} from "prosemirror-model";

import { hasCodeMark, isCodeMarkType } from "./hasCodeMark";
import { normaliseTitle } from "./linkTransaction";
import { markdownInlineParser } from "./markdownParser";

// Offsets are into the parsed text
interface ParsedLink {
  // Null if the link has no text
  contentEnd: number | null;
  end: number;
  mark: Mark;
  start: number;
  textChanges: Array<TextChange>;
}

interface TextChange {
  end: number;
  start: number;
  value: string;
}

interface TypedInput {
  // Where the typed text starts. The document holds `text` up to here.
  from: number;
  // The textblock's text up to `from`, followed by the typed text
  text: string;
  // Where offsets into `text` start
  textblockStart: number;
  typed: string;
}

// Typing the ")" of an inline link or the ">" of an autolink links the text.
// The parser decides whether the text ends in a complete link, and reads its
// text, URL and title as Markdown would. A link that wouldn't mean the same
// once saved doesn't fire. The link text keeps its marks. An autolink in an
// unfinished link's destination or title belongs to it.
export function linkInputRule(markType: MarkType): InputRule {
  return new InputRule(
    /(?:\]\((?:(?!\]\()[\s\S])*\)|<[^\s<>]+>)$/u,
    (state, match, start, end, typed) => {
      const input = typedInput(state, match, start, end, typed);
      if (input === null) {
        return null;
      }
      const link = parseLastLink(markdownInlineParser(), input.text, markType);
      if (
        link?.end !== input.text.length ||
        link.contentEnd === null ||
        (input.text.startsWith("<", link.start) &&
          inUnfinishedLink(input.text, link.start)) ||
        input.textblockStart + link.contentEnd > input.from
      ) {
        return null;
      }
      const from = input.textblockStart + link.start;
      const to = input.textblockStart + link.contentEnd;
      // An autolink's text is its URL
      const urlFrom = input.text.startsWith("<", link.start) ? from : to;
      if (
        state.doc.rangeHasMark(from, input.from, markType) ||
        hasCodeMark(state.doc, from, from + 1) ||
        hasCodeMark(state.doc, to, input.from) ||
        marksVary(state.doc, urlFrom, input.from) ||
        !markApplies(state.doc, from + 1, to, link.mark) ||
        link.textChanges.some(
          (change) =>
            !isTextRun(
              state.doc,
              input.textblockStart + change.start,
              input.textblockStart + change.end,
            ),
        )
      ) {
        return null;
      }
      // Text typed next gets the marks from where the ")" was, not the link's
      const marksAfter = markType.removeFromSet(
        state.storedMarks ?? state.doc.resolve(input.from).marks(),
      );
      const tr = state.tr.delete(to, end);
      for (const change of [...link.textChanges].reverse()) {
        replaceText(tr, change, input.textblockStart);
      }
      tr.delete(from, from + 1);
      return tr
        .addMark(from, tr.mapping.map(to), link.mark)
        .setStoredMarks(marksAfter);
    },
    { inCodeMark: false },
  );
}

// After a "[" and a "](" that no ")" follows yet, in the same paragraph
function inUnfinishedLink(text: string, offset: number): boolean {
  const before =
    text
      .slice(0, offset)
      .split(/\n[\t ]*\n/u)
      .pop() ?? "";
  const open = before.lastIndexOf("](");
  return open > before.lastIndexOf(")") && before.lastIndexOf("[", open) !== -1;
}

// Other Markdown in link text, such as an image or emphasis, is plain text in
// the document and would mean something else in the link
function isPlainText(nodes: ReadonlyArray<PhrasingContent>): boolean {
  return nodes.every((node) => node.type === "text" || node.type === "break");
}

// Text only, with the same marks throughout
function isTextRun(doc: ProseMirrorNode, from: number, to: number): boolean {
  if (marksVary(doc, from, to)) {
    return false;
  }
  let text = true;
  doc.nodesBetween(from, to, (node) => {
    text &&= !node.isInline || node.isText;
  });
  return text;
}

// Whether the textblock allows the mark and no mark between from and to
// excludes it
function markApplies(
  doc: ProseMirrorNode,
  from: number,
  to: number,
  mark: Mark,
): boolean {
  if (!doc.resolve(from).parent.type.allowsMarkType(mark.type)) {
    return false;
  }
  let applies = true;
  doc.nodesBetween(from, to, (node) => {
    applies &&= !node.isInline || mark.isInSet(mark.addToSet(node.marks));
  });
  return applies;
}

// Whether the marks differ between from and to. Formatting on only part of
// Markdown syntax means a mark's input rule took delimiters typed in it.
function marksVary(doc: ProseMirrorNode, from: number, to: number): boolean {
  let marks: ReadonlyArray<Mark> | null = null;
  let varies = false;
  doc.nodesBetween(from, to, (node) => {
    if (node.isInline) {
      marks ??= node.marks;
      varies ||= !Mark.sameSet(marks, node.marks);
    }
  });
  return varies;
}

// The link the text ends with. The text is read as a textblock's content, so no
// line of it starts a block.
function parseLastLink(
  parser: Processor<Root>,
  text: string,
  markType: MarkType,
): ParsedLink | null {
  // A blank line still ends a paragraph, so the link is in the last one
  const { children: blocks } = parser.parse(text);
  const paragraph = blocks[blocks.length - 1] as
    Root["children"][number] | undefined;
  if (paragraph?.type !== "paragraph") {
    return null;
  }
  const link = paragraph.children[paragraph.children.length - 1] as
    PhrasingContent | undefined;
  const start = link?.position?.start.offset;
  const end = link?.position?.end.offset;
  if (
    link?.type !== "link" ||
    start === undefined ||
    end === undefined ||
    !isPlainText(link.children)
  ) {
    return null;
  }
  // U+FFFC stands for an inline node, which a URL or title can't hold
  if (`${link.url}${link.title ?? ""}`.includes("\ufffc")) {
    return null;
  }
  const lastChild = link.children[link.children.length - 1] as
    PhrasingContent | undefined;
  const changes = textChanges(link.children, text);
  if (changes === null) {
    return null;
  }
  return {
    contentEnd: lastChild?.position?.end.offset ?? null,
    end,
    mark: markType.create({
      href: link.url,
      title: normaliseTitle(link.title),
    }),
    start,
    textChanges: changes,
  };
}

// Keeps the marks of the replaced text
function replaceText(
  tr: Transaction,
  change: TextChange,
  textStart: number,
): void {
  const from = textStart + change.start;
  const to = textStart + change.end;
  if (change.value === "") {
    tr.delete(from, to);
  } else {
    tr.replaceWith(
      from,
      to,
      tr.doc.type.schema.text(change.value, tr.doc.nodeAt(from)?.marks),
    );
  }
}

// Resolves escapes and character references in a text node of link text, or
// null if it can't. Only the part that differs is replaced, so that what is
// around it keeps its marks.
function textChange(node: Text, text: string): Array<TextChange> | null {
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  if (start === undefined || end === undefined) {
    return [];
  }
  const typed = text.slice(start, end);
  const { value } = node;
  // Markdown drops whitespace around line endings, which the document keeps.
  // Next to an escape, the two can't be told apart.
  if (/[\t ]\n|\n[\t ]/u.test(typed)) {
    return typed.replace(/\s/gu, "") === value.replace(/\s/gu, "") ? [] : null;
  }
  if (typed === value) {
    return [];
  }
  let prefix = 0;
  while (
    prefix < typed.length &&
    prefix < value.length &&
    typed[prefix] === value[prefix]
  ) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < typed.length - prefix &&
    suffix < value.length - prefix &&
    typed[typed.length - 1 - suffix] === value[value.length - 1 - suffix]
  ) {
    suffix++;
  }
  return [
    {
      end: end - suffix,
      start: start + prefix,
      value: value.slice(prefix, value.length - suffix),
    },
  ];
}

function textChanges(
  nodes: ReadonlyArray<PhrasingContent>,
  text: string,
): Array<TextChange> | null {
  const changes: Array<TextChange> = [];
  for (const node of nodes) {
    const nodeChanges = node.type === "text" ? textChange(node, text) : [];
    if (nodeChanges === null) {
      return null;
    }
    changes.push(...nodeChanges);
  }
  return changes;
}

// The text before the offset as the input rules parse it, with offsets that
// match positions. A hard break is a line ending and another inline node is
// U+FFFC per position. Code text lost its delimiters, so it is "§": punctuation
// like a backtick, but not one a backslash escapes.
function textForParsing(textblock: ProseMirrorNode, to: number): string {
  let text = "";
  textblock.forEach((node, offset) => {
    if (offset >= to) {
      return;
    }
    const length = Math.min(node.nodeSize, to - offset);
    if (node.type.name === "hard_break") {
      text += "\n";
    } else if (!node.isText) {
      text += "\ufffc".repeat(length);
    } else if (node.marks.some((mark) => isCodeMarkType(mark.type))) {
      text += "\u00a7".repeat(length);
    } else {
      text += (node.text ?? "").slice(0, length);
    }
  });
  return text;
}

// Null if the typed text replaces content across textblocks
function typedInput(
  state: EditorState,
  match: RegExpMatchArray,
  start: number,
  end: number,
  typed: string,
): TypedInput | null {
  const from = start + match[0].length - typed.length;
  const $from = state.doc.resolve(from);
  if (!$from.sameParent(state.doc.resolve(end))) {
    return null;
  }
  return {
    from,
    text: `${textForParsing($from.parent, $from.parentOffset)}${typed}`,
    textblockStart: $from.start(),
    typed,
  };
}
