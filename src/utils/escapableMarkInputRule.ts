import type { MarkType } from "prosemirror-model";
import type { EditorState, Transaction } from "prosemirror-state";

import { InputRule } from "prosemirror-inputrules";
import { MarkInputRule } from "prosemirror-unified";

import { includesCodeMark } from "./hasCodeMark";
import { maskTypedCode, placeholder } from "./typedCode";

type InputRuleHandler = (
  state: EditorState,
  match: RegExpMatchArray,
  start: number,
  end: number,
  typed: string,
) => Transaction | null;

// A MarkInputRule whose matcher sees characters escaped with a backslash, and
// the content of inline code that is still being typed, as other punctuation. The
// backslashes stay in the document. For a code mark, whose content has no escapes,
// the matcher has to check for them itself, and only doesn't see backslashes that
// are in inline code already.
export function escapableMarkInputRule(
  matcher: RegExp,
  markType: MarkType,
): InputRule {
  const isCode = Boolean(markType.spec.code);
  // The types of prosemirror-inputrules leave out `handler`
  const { handler } = new MarkInputRule(matcher, markType, {
    allowLeafNodes: !isCode,
  }) as unknown as { handler: InputRuleHandler };
  // Whether a backslash is in inline code, where it doesn't escape, isn't known
  // until the handler runs, so the rule itself matches any text
  return new InputRule(
    /^[\s\S]+$/u,
    (state, { 0: text }, start, end, typed) => {
      const masked = maskCodeMarks(
        state,
        text,
        start,
        start + text.length - typed.length,
      );
      const match = matcher.exec(
        isCode ? masked : maskEscapes(maskTypedCode(state.schema, masked)),
      );
      // Like prosemirror-inputrules, skips a match that starts in the typed text
      if (match === null || match[0].length < typed.length) {
        return null;
      }
      return handler(
        state,
        unmaskMatch(match, text),
        start + match.index,
        end,
        typed,
      );
    },
  );
}

// Keeps the length of the text, so that offsets still match positions
function maskCodeMarks(
  state: EditorState,
  text: string,
  start: number,
  from: number,
): string {
  let masked = text;
  state.doc.nodesBetween(start, from, (node, pos) => {
    if (node.isText && includesCodeMark(node.marks)) {
      const codeStart = Math.max(pos - start, 0);
      const codeEnd = Math.min(pos + node.nodeSize, from) - start;
      masked =
        masked.slice(0, codeStart) +
        masked.slice(codeStart, codeEnd).replace(/[\\`]/gu, placeholder) +
        masked.slice(codeEnd);
    }
  });
  return masked;
}

function maskEscapes(text: string): string {
  return text.replace(/\\(?=[\p{P}\p{S}])\p{ASCII}/gu, (escape) =>
    escape === "\\\\" ? placeholder.repeat(2) : `\\${placeholder}`,
  );
}

// MarkInputRule compares the matched text with the document and inserts typed
// content from the groups, which follow each other and make up the whole match
function unmaskMatch(match: RegExpExecArray, text: string): RegExpExecArray {
  const groups = { ...match.groups };
  let offset = match.index;
  for (const name of ["opening", "content", "closing", "trailing"]) {
    const { length } = groups[name];
    groups[name] = text.slice(offset, offset + length);
    offset += length;
  }
  match[0] = text.slice(match.index);
  match.groups = groups;
  return match;
}
