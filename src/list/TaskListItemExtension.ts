import type { BlockContent, DefinitionContent, ListItem } from "mdast";
import type { InputRule } from "prosemirror-inputrules";
import type {
  DOMOutputSpec,
  NodeSpec,
  Node as ProseMirrorNode,
  Schema,
} from "prosemirror-model";
import type { Command } from "prosemirror-state";
import type { NodeViewConstructor } from "prosemirror-view";
import type { Node as UnistNode } from "unist";

import {
  gfmTaskListItemFromMarkdown,
  gfmTaskListItemToMarkdown,
} from "mdast-util-gfm-task-list-item";
import { gfmTaskListItem } from "micromark-extension-gfm-task-list-item";
import {
  createProseMirrorNode,
  EnterInputRule,
  NodeExtension,
} from "prosemirror-unified";

import type { UnifiedProcessor } from "../utils/UnifiedProcessor";

import {
  findControlInput,
  focusControlInput,
  leavesTextblockStart,
} from "../controls/nodeViewControl";
import { buildUnifiedExtension } from "../utils/buildUnifiedExtension";
import { isAtEndOfTextblock } from "../utils/isAtEndOfTextblock";
import { isAtStart } from "../utils/isAtStart";
import { typedSpace } from "../utils/typedSpace";
import { listItemKeymap } from "./listItemKeymap";
import { writtenChildren } from "./listSpread";
import { contentId, TaskListItemView } from "./TaskListItemView";

export class TaskListItemExtension extends NodeExtension<ListItem> {
  private static focusCheckbox(direction: "left" | "right"): Command {
    return (state, dispatch, view): boolean => {
      const { $from, empty } = state.selection;
      if (
        view === undefined ||
        !view.editable ||
        !empty ||
        !$from.parent.isTextblock ||
        $from.node(-1).type.name !== "task_list_item" ||
        $from.index(-1) !== 0
      ) {
        return false;
      }
      const checkbox = findControlInput(
        view,
        $from.before(-1),
        "prosemirror-remark-task-list-item-checkbox",
      );
      if (
        checkbox === null ||
        // A disabled checkbox, e.g. from toDOM without the node view, can't
        // take focus
        checkbox.disabled ||
        // At the start, the key that leaves the text on the checkbox's side.
        // In an empty paragraph, the checkbox's own side decides.
        !leavesTextblockStart(
          view,
          $from,
          direction,
          () => checkbox.parentElement ?? checkbox,
        )
      ) {
        return false;
      }
      return !dispatch || focusControlInput(view, checkbox);
    };
  }

  public override proseMirrorInputRules(
    proseMirrorSchema: Schema<string, string>,
  ): Array<InputRule> {
    return [
      // On Enter at the end of the paragraph, the item stays as it is rather
      // than being split or lifted out of the list, as with a space.
      // Elsewhere, Enter splits the item as usual.
      new EnterInputRule(
        new RegExp(`^\\[(?<checked>[\\sx]?)\\](?:${typedSpace}|\\n)$`, "iu"),
        (state, match, start, end) => {
          const $start = state.doc.resolve(start);
          if (
            $start.node(-1).type.name !== "regular_list_item" ||
            $start.parent.type.name !== "paragraph" ||
            $start.index(-1) !== 0 ||
            (match[0].endsWith("\n") && !isAtEndOfTextblock(state, end))
          ) {
            return null;
          }
          return state.tr
            .delete(start, end)
            .setNodeMarkup(
              $start.before(-1),
              proseMirrorSchema.nodes[this.proseMirrorNodeName()],
              { checked: match.groups?.["checked"].toLowerCase() === "x" },
            );
        },
        { inCodeMark: false },
      ),
    ];
  }

  public override proseMirrorKeymap(
    proseMirrorSchema: Schema<string, string>,
  ): Record<string, Command> {
    return {
      ...listItemKeymap(proseMirrorSchema.nodes[this.proseMirrorNodeName()], {
        checked: false,
      }),
      ArrowLeft: TaskListItemExtension.focusCheckbox("left"),
      ArrowRight: TaskListItemExtension.focusCheckbox("right"),
      Backspace: (state, dispatch, view): boolean => {
        if (!isAtStart(state, view)) {
          return false;
        }
        const { $anchor } = state.selection;
        if (
          $anchor.node(-1).type.name !== "task_list_item" ||
          $anchor.index(-1) !== 0
        ) {
          return false;
        }
        if (dispatch === undefined) {
          return true;
        }
        dispatch(
          state.tr.setNodeMarkup(
            $anchor.before(-1),
            proseMirrorSchema.nodes["regular_list_item"],
          ),
        );
        return true;
      },
    };
  }

  public override proseMirrorNodeName(): string {
    return "task_list_item";
  }

  public override proseMirrorNodeSpec(): NodeSpec {
    return {
      attrs: { checked: { default: false } },
      content: "paragraph block*",
      defining: true,
      group: "list_item",
      parseDOM: [
        {
          getAttrs: (dom: HTMLElement): false | { checked: boolean } => {
            // No instanceof check: the DOM may come from another window, e.g.
            // an iframe
            const checkbox =
              dom.querySelector<HTMLInputElement>(
                ":scope > input[type=checkbox], :scope > span > input[type=checkbox]",
              ) ?? findLooseCheckbox(dom);
            if (checkbox === null) {
              return false;
            }
            return { checked: checkbox.checked };
          },
          priority: 60,
          tag: "li",
        },
      ],
      toDOM: (node: ProseMirrorNode): DOMOutputSpec => {
        // The checkbox takes its accessible name from the item's content
        const id = contentId();
        return [
          "li",
          {
            class: "prosemirror-remark-task-list-item",
            "data-checked": node.attrs["checked"] as boolean,
          },
          [
            "span",
            {
              class: "prosemirror-remark-task-list-item-checkbox",
              contenteditable: "false",
            },
            [
              "input",
              {
                "aria-labelledby": id,
                checked: (node.attrs["checked"] as boolean)
                  ? "checked"
                  : undefined,
                disabled: "disabled",
                type: "checkbox",
              },
            ],
          ],
          [
            "div",
            { class: "prosemirror-remark-task-list-item-content", id },
            0,
          ],
        ];
      },
    };
  }

  public override proseMirrorNodeToUnistNodes(
    node: ProseMirrorNode,
    convertedChildren: Array<BlockContent | DefinitionContent>,
  ): Array<ListItem> {
    return [
      {
        checked: node.attrs["checked"] as boolean,
        children: writtenChildren(node, convertedChildren),
        // The list sets its own looseness on its items
        spread: false,
        type: this.unistNodeName(),
      },
    ];
  }

  public override proseMirrorNodeView(): NodeViewConstructor | null {
    return (node, view, getPos) => new TaskListItemView(node, view, getPos);
  }

  public override unifiedInitializationHook(
    processor: UnifiedProcessor,
  ): UnifiedProcessor {
    return processor.use(
      buildUnifiedExtension(
        [gfmTaskListItem()],
        [gfmTaskListItemFromMarkdown()],
        [gfmTaskListItemToMarkdown()],
      ),
    );
  }

  public override unistNodeName(): "listItem" {
    return "listItem";
  }

  public override unistNodeToProseMirrorNodes(
    node: ListItem,
    proseMirrorSchema: Schema<string, string>,
    convertedChildren: Array<ProseMirrorNode>,
  ): Array<ProseMirrorNode> {
    const paragraph = proseMirrorSchema.nodes["paragraph"];
    const index = isEncodedEmpty(node)
      ? convertedChildren.findIndex((child) => child.type === paragraph)
      : -1;
    return createProseMirrorNode(
      this.proseMirrorNodeName(),
      proseMirrorSchema,
      convertedChildren.map((child, i) =>
        i === index ? paragraph.create() : child,
      ),
      { checked: node.checked },
    );
  }

  public override unistToProseMirrorTest(node: UnistNode): boolean {
    return (
      node.type === this.unistNodeName() &&
      "checked" in node &&
      typeof node.checked === "boolean"
    );
  }
}

// Rendered loose lists have the checkbox inside the item's first paragraph
function findLooseCheckbox(item: HTMLElement): HTMLInputElement | null {
  const checkbox = item.querySelector<HTMLInputElement>(
    ":scope > p:first-child > input[type=checkbox]:first-child",
  );
  return checkbox?.parentElement &&
    !hasTextBefore(checkbox.parentElement) &&
    !hasTextBefore(checkbox)
    ? checkbox
    : null;
}

// `:first-child` ignores text
function hasTextBefore(element: Element): boolean {
  let sibling = element.previousSibling;
  while (sibling !== null) {
    if (
      sibling.nodeType === sibling.TEXT_NODE &&
      sibling.textContent?.trim() !== ""
    ) {
      return true;
    }
    sibling = sibling.previousSibling;
  }
  return false;
}

// A check needs content after it, so mdast-util-gfm-task-list-item writes an
// empty paragraph as an encoded space. Trailing spaces in Markdown are
// stripped, so a lone space can only be written encoded too, and it's read as
// the empty paragraph.
function isEncodedEmpty(item: ListItem): boolean {
  const paragraph = item.children.find((child) => child.type !== "definition");
  return (
    paragraph?.type === "paragraph" &&
    paragraph.children.length === 1 &&
    paragraph.children[0].type === "text" &&
    paragraph.children[0].value === " "
  );
}
