import type { MarkType } from "prosemirror-model";
import type { EditorState, Transaction } from "prosemirror-state";

import { InputRule } from "prosemirror-inputrules";
import { MarkInputRule } from "prosemirror-unified";

import { maskCodeMarks } from "./maskText";

type InputRuleHandler = (
  state: EditorState,
  match: RegExpMatchArray,
  start: number,
  end: number,
  typed: string,
) => Transaction | null;

// A MarkInputRule for a code mark, whose matcher doesn't see backslashes and
// backticks that are in inline code already. The content of a code mark has no
// escapes, so the matcher has to check for an escaped opening delimiter itself.
export function codeMarkInputRule(
  matcher: RegExp,
  markType: MarkType,
): InputRule {
  // The types of prosemirror-inputrules leave out `handler`
  const { handler } = new MarkInputRule(matcher, markType) as unknown as {
    handler: InputRuleHandler;
  };
  // Whether a backslash is in inline code, where it doesn't escape, isn't known
  // until the handler runs, so the rule itself matches any text
  return new InputRule(
    /^[\s\S]+$/u,
    (state, { 0: text }, start, end, typed) => {
      const match = matcher.exec(
        maskCodeMarks(
          state.doc,
          text,
          start,
          start + text.length - typed.length,
        ),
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
