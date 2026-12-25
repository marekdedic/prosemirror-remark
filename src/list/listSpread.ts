import type { BlockContent, DefinitionContent, List, ListContent } from "mdast";
import type { NodeType, Node as ProseMirrorNode } from "prosemirror-model";

import { htmlKind } from "../html/htmlKind";
import { isDelimiterCell } from "../table/tableDelimiter";
import { isTable } from "../table/tableRole";
import { lineEnding } from "../utils/lineEnding";
import { isWrittenEmpty, writtenInlines } from "../utils/trailingBreaks";
import { isList, isListItem, isTaskListItem } from "./listNodes";

// Whether the list's content can't be written as tight Markdown, which would
// then be read back as a loose list. Mirrors `join` in mdast-util-to-markdown
// for the stringify options of `MarkdownExtension`.
export function isLoosenessForced(list: ProseMirrorNode): boolean {
  for (let i = 0; i < list.childCount; i++) {
    const blocks = writtenBlocks(list.child(i));
    for (let j = 1; j < blocks.length; j++) {
      if (needsBlankLine(blocks[j - 1], blocks[j])) {
        return true;
      }
    }
  }
  return false;
}

// Items carry the list's looseness, so that blank lines separate a loose
// list's blocks inside its items too, not only the items.
export function itemsWithListSpread(
  items: Array<ListContent>,
  spread: boolean,
): Array<ListContent> {
  return items.map((item) => ({ ...item, spread }));
}

// Also reads `data-spread` on the items, which HTML copied from earlier
// versions has.
export function parseListSpread(dom: HTMLElement): boolean {
  return (
    dom.getAttribute("data-spread") === "true" ||
    Array.from(dom.children).some(
      (child) =>
        child.tagName.toLowerCase() === "li" &&
        child.getAttribute("data-spread") === "true",
    )
  );
}

// CommonMark looseness: items separated by blank lines, or an item with a
// blank line between its own children.
export function unistListSpread(list: List): boolean {
  return (
    list.spread === true || list.children.some((item) => item.spread === true)
  );
}

// Filters the converted children rather than the item's, since an extension
// may convert a node to any number of unist nodes
export function writtenChildren(
  item: ProseMirrorNode,
  children: Array<BlockContent | DefinitionContent>,
): Array<BlockContent | DefinitionContent> {
  return children.filter((child, index) =>
    isWritten(
      item.type,
      index,
      child.type === "paragraph" && child.children.length === 0,
    ),
  );
}

function allowsLazyContinuation(node: ProseMirrorNode): boolean {
  return endsIn(node, ({ type }) => type.name === "paragraph");
}

// Whether the node, or the last block in it at any depth, passes the test
function endsIn(
  node: ProseMirrorNode,
  test: (node: ProseMirrorNode) => boolean,
): boolean {
  if (test(node)) {
    return true;
  }
  if (isListItem(node.type)) {
    // An item whose only content isn't written ends in a bare marker, which
    // nothing can continue
    const blocks = writtenBlocks(node);
    return blocks.length > 0 && endsIn(blocks[blocks.length - 1], test);
  }
  return (
    (node.type.name === "blockquote" || isList(node.type)) &&
    node.lastChild !== null &&
    endsIn(node.lastChild, test)
  );
}

function hasDelimiterHeader(table: ProseMirrorNode): boolean {
  return table
    .child(0)
    .children.every(
      ({ childCount, firstChild }) =>
        childCount === 1 &&
        firstChild?.isText === true &&
        firstChild.marks.length === 0 &&
        isDelimiterCell(firstChild.text ?? ""),
    );
}

// Mirrors HeadingExtension: a level 1 or 2 heading that spans lines is written
// as setext, unless it starts with HTML or has no text, not even an image's alt
function isSetextHeading(node: ProseMirrorNode): boolean {
  if (node.type.name !== "heading" || (node.attrs["level"] as number) > 2) {
    return false;
  }
  const inlines = writtenInlines(node);
  return (
    inlines.some(
      (child) =>
        child.type.name === "hard_break" ||
        lineEnding.test(
          child.text ?? (child.attrs["value"] as string | undefined) ?? "",
        ),
    ) &&
    inlines.some(
      ({ attrs, text }) =>
        (text ??
          (attrs["value"] as string | undefined) ??
          (attrs["alt"] as string | null | undefined) ??
          "") !== "",
    ) &&
    !(inlines[0].type.name === "html_inline" && inlines[0].marks.length === 0)
  );
}

// Markdown has no way to write an empty paragraph in a list item, so they're
// left out: an item starts with at most one blank line, so writing one as
// nothing would end the item, and elsewhere it would add a blank line that
// makes the list loose. A task item's first paragraph is written with its
// checkbox, so it's kept.
function isWritten(
  itemType: NodeType,
  index: number,
  isEmptyParagraph: boolean,
): boolean {
  return !isEmptyParagraph || (index === 0 && isTaskListItem(itemType));
}

function needsBlankLine(
  left: ProseMirrorNode,
  right: ProseMirrorNode,
): boolean {
  if (isTable(left)) {
    // Only a blank line or the start of another block ends a table. Anything
    // else would become its rows.
    return (
      right.type.name === "paragraph" ||
      isTable(right) ||
      isSetextHeading(right) ||
      (right.type.name === "html_block" &&
        htmlKind(right.attrs["value"] as string) === undefined)
    );
  }
  // The paragraph would become the table's header, or the table would continue
  // the paragraph or table at the container's end
  if (
    isTable(right) &&
    (left.type.name === "paragraph"
      ? hasDelimiterHeader(right)
      : endsIn(left, (node) => node.type.name === "paragraph" || isTable(node)))
  ) {
    return true;
  }
  // HTML that only ends at a blank line would swallow the block after it
  if (left.type.name === "html_block") {
    const kind = htmlKind(left.attrs["value"] as string);
    if (kind === undefined || kind === 6 || kind === 7) {
      return true;
    }
  }
  // Kind 7 HTML can't interrupt a paragraph, so it would join it
  if (right.type.name === "html_block") {
    const kind = htmlKind(right.attrs["value"] as string);
    return (kind === undefined || kind === 7) && allowsLazyContinuation(left);
  }
  // Lazy continuation: the paragraph, or the setext heading's text, would join
  // the paragraph before it
  if (right.type.name === "paragraph" || isSetextHeading(right)) {
    return allowsLazyContinuation(left);
  }
  if (left.type.name === "paragraph") {
    // `---` under a paragraph is a setext heading underline, and a list not
    // starting at 1 can't interrupt a paragraph
    return (
      right.type.name === "horizontal_rule" ||
      (isList(right.type) &&
        typeof right.attrs["start"] === "number" &&
        right.attrs["start"] !== 1)
    );
  }
  // Two blockquotes would be one
  return left.type.name === "blockquote" && right.type.name === "blockquote";
}

function writtenBlocks(item: ProseMirrorNode): Array<ProseMirrorNode> {
  const blocks: Array<ProseMirrorNode> = [];
  item.forEach((child, _offset, index) => {
    if (
      isWritten(
        item.type,
        index,
        child.type.name === "paragraph" && isWrittenEmpty(child),
      )
    ) {
      blocks.push(child);
    }
  });
  return blocks;
}
