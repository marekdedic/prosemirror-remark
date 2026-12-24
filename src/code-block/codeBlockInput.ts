import type { NodeType, ResolvedPos } from "prosemirror-model";
import type { EditorState, Transaction } from "prosemirror-state";

import { InputRule } from "prosemirror-inputrules";
import { EnterInputRule } from "prosemirror-unified";

import { isAtEndOfTextblock } from "../utils/isAtEndOfTextblock";
import { markdownParser } from "../utils/markdownParser";
import { typedSpace, typedSpaceCharacters } from "../utils/typedSpace";
import { type CodeBlockAttrs, codeBlockAttrs } from "./codeBlockAttrs";

// A line that starts like an opening fence. Whether it is one is up to the
// parser, see parseFenceLine.
const fenceStart = /^ {0,3}(?:`{3}|~{3})/u;

// A fence followed by at most one word, which is all that can be typed: the
// first space already converts the paragraph. Text with a space or tab after
// the fence is prose, even if CommonMark would read it as a fence with a meta.
// A line break, image or hard break (U+FFFC in the text the input rules see)
// ends the line early.
const typeableFenceLine = new RegExp(
  `${fenceStart.source}[^\\t\\n\\r \\ufffc]*$`,
  "u",
);

// A fence followed by a language and a space, or a fence line followed by
// Enter, which converts the paragraph if it is a typeable fence line. Before a
// typed space, the language can't contain a non-breaking space, as browsers may
// produce one for a typed space. Before Enter, it can, as CommonMark reads it.
const fenceLineEnd = new RegExp(
  `${fenceStart.source}(?:[^\\t${typedSpaceCharacters}]*${typedSpace}|.*\\n)$`,
  "u",
);

// Anything typed into a paragraph that starts like a fence, except Enter
const fenceLineInput = new RegExp(`${fenceStart.source}.*$`, "u");

export function codeBlockInputRules(nodeType: NodeType): Array<InputRule> {
  return [
    // Like textblockTypeInputRule, but only for a whole paragraph that is a
    // fence line. On Enter, it replaces what Enter does, so the block isn't
    // split after it, and runs before the mark input rules, which would strip
    // delimiters from the language.
    new EnterInputRule(
      fenceLineEnd,
      (state, match, start, end, typed) => {
        // Typed text of any length (e.g. "js " from autocomplete) is read as
        // part of the line
        const attrs = typedFenceAttrs(
          state,
          match,
          start,
          end,
          typed,
          nodeType,
        );
        return attrs === null
          ? null
          : toCodeBlock(state.tr, start, end, nodeType, attrs).scrollIntoView();
      },
      { inCodeMark: false },
    ),
    // While a paragraph is a fence line, typed text is inserted as it is, so
    // that the mark input rules after this one don't strip delimiters from
    // the language
    new InputRule(
      fenceLineInput,
      (state, match, start, end, typed) =>
        startsTextblock(state, start, end) &&
        canBecomeCodeBlock(state.doc.resolve(end), nodeType) &&
        parseFenceLine(match[0]) !== null
          ? state.tr.insertText(
              typed,
              start + match[0].length - typed.length,
              end,
            )
          : null,
      { inCodeMark: false, undoable: false },
    ),
    // Like textblockTypeInputRule, but only in a paragraph, as with fences.
    // Text after the spaces becomes the code, as in CommonMark.
    new InputRule(
      new RegExp(`^${typedSpace}{4}$`, "u"),
      (state, _, start, end) =>
        startsTextblock(state, start, end) &&
        canBecomeCodeBlock(state.doc.resolve(start), nodeType)
          ? toCodeBlock(state.tr, start, end, nodeType)
          : null,
      { inCodeMark: false },
    ),
  ];
}

function canBecomeCodeBlock($pos: ResolvedPos, nodeType: NodeType): boolean {
  return (
    // A heading whose text is a fence stays a heading, as in CommonMark
    $pos.parent.type.name === "paragraph" &&
    $pos.node(-1).canReplaceWith($pos.index(-1), $pos.indexAfter(-1), nodeType)
  );
}

// The attributes of a typeable fence line, as CommonMark reads it, or null if
// the text isn't one
function parseFenceLine(text: string): CodeBlockAttrs | null {
  if (!typeableFenceLine.test(text)) {
    return null;
  }
  const { children } = markdownParser().parse(`${text}\n`);
  const [node] = children;
  // Indented code has the line as its value, an unclosed fence has none
  if (children.length !== 1 || node.type !== "code" || node.value !== "") {
    return null;
  }
  return codeBlockAttrs(node.lang, node.meta);
}

// Whether an input rule's match covers a textblock from its start, and the typed
// text doesn't replace content across textblocks
function startsTextblock(
  state: EditorState,
  start: number,
  end: number,
): boolean {
  const $start = state.doc.resolve(start);
  return $start.parentOffset === 0 && $start.sameParent(state.doc.resolve(end));
}

// `from` to `to` is the fence line or indentation that the code block replaces
function toCodeBlock(
  tr: Transaction,
  from: number,
  to: number,
  nodeType: NodeType,
  attrs?: CodeBlockAttrs,
): Transaction {
  return tr.delete(from, to).setBlockType(from, from, nodeType, attrs);
}

// The attributes for the fence line an input rule's match completes at the end
// of the paragraph, the match's last character being the space or line ending
// that ends the line. Enter over a selection is left to the usual handling.
function typedFenceAttrs(
  state: EditorState,
  match: RegExpMatchArray,
  start: number,
  end: number,
  typed: string,
  nodeType: NodeType,
): CodeBlockAttrs | null {
  const $end = state.doc.resolve(end);
  const isAtEnd =
    typed === "\n"
      ? isAtEndOfTextblock(state, end)
      : $end.parentOffset === $end.parent.content.size;
  return isAtEnd &&
    startsTextblock(state, start, end) &&
    canBecomeCodeBlock($end, nodeType)
    ? parseFenceLine(match[0].slice(0, -1))
    : null;
}
