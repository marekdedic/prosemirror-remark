import type { Break } from "mdast";
import type {
  DOMOutputSpec,
  NodeSpec,
  Node as ProseMirrorNode,
  Schema,
} from "prosemirror-model";
import type { Command } from "prosemirror-state";

import { chainCommands, exitCode } from "prosemirror-commands";
import { createProseMirrorNode, NodeExtension } from "prosemirror-unified";

import { canInsertInline } from "../utils/insertNode";
import { isMac } from "../utils/keyboard";

export class BreakExtension extends NodeExtension<Break> {
  public override proseMirrorKeymap(
    proseMirrorSchema: Schema<string, string>,
  ): Record<string, Command> {
    const nodeType = proseMirrorSchema.nodes[this.proseMirrorNodeName()];
    const command = chainCommands(exitCode, (state, dispatch) => {
      if (!canInsertInline(state, nodeType)) {
        return false;
      }
      if (dispatch) {
        const { $from, $to, empty } = state.selection;
        // The marks replaceSelectionWith would inherit.
        const marks =
          state.storedMarks ??
          (empty ? $from.marks() : ($from.marksAcross($to) ?? []));
        // A break at the end of bold, italic or strikethrough text is written
        // after the closing delimiter, so it parses back outside the mark. It
        // only gets the marks that continue after it, so that the document
        // matches what is parsed. A link would keep it, but is left out too.
        const marksAfter = $to.nodeAfter?.marks ?? [];
        dispatch(
          state.tr
            .replaceSelectionWith(
              nodeType.create(
                null,
                null,
                marks.filter((mark) => mark.isInSet(marksAfter)),
              ),
              false,
            )
            .setStoredMarks(marks)
            .scrollIntoView(),
        );
      }
      return true;
    });

    return {
      "Mod-Enter": command,
      "Shift-Enter": command,
      ...(isMac() && { "Ctrl-Enter": command }),
    };
  }

  public override proseMirrorNodeName(): string {
    return "hard_break";
  }

  public override proseMirrorNodeSpec(): NodeSpec {
    return {
      group: "inline",
      inline: true,
      parseDOM: [{ tag: "br" }],
      selectable: false,
      toDOM: (): DOMOutputSpec => ["br"],
    };
  }

  public override proseMirrorNodeToUnistNodes(): Array<Break> {
    return [{ type: this.unistNodeName() }];
  }

  public override unistNodeName(): "break" {
    return "break";
  }

  public override unistNodeToProseMirrorNodes(
    _node: Break,
    proseMirrorSchema: Schema<string, string>,
    convertedChildren: Array<ProseMirrorNode>,
  ): Array<ProseMirrorNode> {
    return createProseMirrorNode(
      this.proseMirrorNodeName(),
      proseMirrorSchema,
      convertedChildren,
    );
  }
}
