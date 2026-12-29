import type { Heading, PhrasingContent } from "mdast";
import type { InputRule } from "prosemirror-inputrules";
import type {
  Attrs,
  DOMOutputSpec,
  NodeSpec,
  NodeType,
  Node as ProseMirrorNode,
  Schema,
} from "prosemirror-model";
import type { Command } from "prosemirror-state";

import {
  createProseMirrorNode,
  EnterInputRule,
  type Extension,
  NodeExtension,
} from "prosemirror-unified";

import { isAtStart } from "../utils/isAtStart";
import { lineEndingGlobal } from "../utils/lineEnding";
import { replaceParagraphOnEnter } from "../utils/replaceParagraphOnEnter";
import { withoutTrailingBreaks } from "../utils/trailingBreaks";
import { transactionCommand } from "../utils/transactionCommand";
import { ParagraphExtension } from "./ParagraphExtension";
import { TextExtension } from "./TextExtension";

const singleLine = (node: PhrasingContent): PhrasingContent => {
  if (node.type === "break") {
    return { type: "text", value: " " };
  }
  if ("value" in node) {
    return { ...node, value: node.value.replace(lineEndingGlobal, " ") };
  }
  if ("children" in node) {
    return { ...node, children: node.children.map(singleLine) };
  }
  return node;
};

const withLevel =
  (heading: NodeType, level: number) =>
  (node: ProseMirrorNode): Attrs =>
    node.type === heading ? { ...node.attrs, level } : { level };

export class HeadingExtension extends NodeExtension<Heading> {
  private static headingLevelCommandBuilder(
    proseMirrorSchema: Schema<string, string>,
    levelUpdate: -1 | 1,
    onlyAtStart: boolean,
  ): Command {
    return (state, dispatch, view) => {
      if (onlyAtStart && !isAtStart(state, view)) {
        return false;
      }

      const { $anchor } = state.selection;
      const headingNode = $anchor.parent;
      if (headingNode.type.name !== "heading") {
        return false;
      }

      const newHeadingLevel =
        (headingNode.attrs["level"] as number) + levelUpdate;

      if (newHeadingLevel < 0 || newHeadingLevel > 6) {
        return false;
      }
      if (dispatch === undefined) {
        return true;
      }

      const headingPosition = $anchor.before($anchor.depth);

      if (newHeadingLevel > 0) {
        dispatch(
          state.tr.setNodeAttribute(headingPosition, "level", newHeadingLevel),
        );
      } else {
        dispatch(
          state.tr.setNodeMarkup(
            headingPosition,
            proseMirrorSchema.nodes["paragraph"],
          ),
        );
      }
      return true;
    };
  }

  public override dependencies(): Array<Extension> {
    return [new ParagraphExtension(), new TextExtension()];
  }

  public override proseMirrorInputRules(
    proseMirrorSchema: Schema<string, string>,
  ): Array<InputRule> {
    return [
      // Like textblockTypeInputRule on a space. Unlike the blockquote and list
      // rules, this one also applies on Enter (\s matches the line ending Enter
      // is passed as), as an empty heading followed by a new paragraph. There,
      // Enter in the new empty block would lift it out again, undoing the
      // rule. On Enter, it replaces the paragraph itself, so that the following
      // Enter handling can't lift the heading out of a list or blockquote, and
      // applies only at the end of the line.
      new EnterInputRule(
        /^\s{0,3}(?<hashes>#{1,6})\s$/u,
        (state, match, start, end) => {
          const nodeType = proseMirrorSchema.nodes[this.proseMirrorNodeName()];
          const level = match.groups?.["hashes"].length ?? 1;
          if (match[0].endsWith("\n")) {
            return replaceParagraphOnEnter(state, start, end, nodeType, {
              level,
            });
          }
          const $start = state.doc.resolve(start);
          if (
            !$start
              .node(-1)
              .canReplaceWith($start.index(-1), $start.indexAfter(-1), nodeType)
          ) {
            return null;
          }
          return state.tr
            .delete(start, end)
            .setBlockType(start, start, nodeType, withLevel(nodeType, level));
        },
        { inCodeMark: false },
      ),
    ];
  }

  public override proseMirrorKeymap(
    proseMirrorSchema: Schema<string, string>,
  ): Record<string, Command> {
    const keymap: Record<string, Command> = {
      "#": HeadingExtension.headingLevelCommandBuilder(
        proseMirrorSchema,
        1,
        true,
      ),
      Backspace: HeadingExtension.headingLevelCommandBuilder(
        proseMirrorSchema,
        -1,
        true,
      ),
      "Shift-Tab": HeadingExtension.headingLevelCommandBuilder(
        proseMirrorSchema,
        -1,
        false,
      ),
      Tab: HeadingExtension.headingLevelCommandBuilder(
        proseMirrorSchema,
        1,
        false,
      ),
    };

    const heading = proseMirrorSchema.nodes[this.proseMirrorNodeName()];
    for (let level = 1; level <= 6; level++) {
      keymap[`Shift-Mod-${level.toString()}`] = transactionCommand(
        ({ selection, tr }) => {
          for (const { $from, $to } of selection.ranges) {
            tr.setBlockType(
              $from.pos,
              $to.pos,
              heading,
              withLevel(heading, level),
            );
          }
          return tr.docChanged ? tr.scrollIntoView() : null;
        },
      );
    }
    return keymap;
  }

  public override proseMirrorNodeName(): string {
    return "heading";
  }

  public override proseMirrorNodeSpec(): NodeSpec {
    return {
      attrs: { level: { default: 1 } },
      content: "inline*",
      defining: true,
      group: "block",
      parseDOM: [
        { attrs: { level: 1 }, tag: "h1" },
        { attrs: { level: 2 }, tag: "h2" },
        { attrs: { level: 3 }, tag: "h3" },
        { attrs: { level: 4 }, tag: "h4" },
        { attrs: { level: 5 }, tag: "h5" },
        { attrs: { level: 6 }, tag: "h6" },
      ],
      toDOM: (node: ProseMirrorNode): DOMOutputSpec => [
        `h${(node.attrs["level"] as number).toString()}`,
        0,
      ],
    };
  }

  public override proseMirrorNodeToUnistNodes(
    node: ProseMirrorNode,
    convertedChildren: Array<PhrasingContent>,
  ): Array<Heading> {
    const depth = node.attrs["level"] as 1 | 2 | 3 | 4 | 5 | 6;
    // A trailing hard break would leave an empty last line, which ends a
    // setext heading before its underline.
    const children = withoutTrailingBreaks(convertedChildren);
    // A level 1 or 2 heading with a line break is written as setext by
    // mdast-util-to-markdown. Other levels can't span lines, and a setext
    // heading starting with HTML could be read as an HTML block.
    const oneLine = depth > 2 || children[0]?.type === "html";
    return [
      {
        children: oneLine ? children.map(singleLine) : children,
        depth,
        type: this.unistNodeName(),
      },
    ];
  }

  public override unistNodeName(): "heading" {
    return "heading";
  }

  public override unistNodeToProseMirrorNodes(
    node: Heading,
    proseMirrorSchema: Schema<string, string>,
    convertedChildren: Array<ProseMirrorNode>,
  ): Array<ProseMirrorNode> {
    return createProseMirrorNode(
      this.proseMirrorNodeName(),
      proseMirrorSchema,
      convertedChildren,
      {
        level: node.depth,
      },
    );
  }
}
