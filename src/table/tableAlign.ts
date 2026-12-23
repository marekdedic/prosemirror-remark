import type { AlignType } from "mdast";
import type { Node as ProseMirrorNode } from "prosemirror-model";

import { Plugin } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";

import { isTable } from "./tableRole";

export function isTableAlign(value: unknown): value is AlignType {
  return (
    value === null ||
    value === "center" ||
    value === "left" ||
    value === "right"
  );
}

// Only header cells store their alignment, so body cells get their column's when
// displayed
export function tableAlignPlugin(): Plugin<DecorationSet> {
  const plugin: Plugin<DecorationSet> = new Plugin<DecorationSet>({
    props: {
      decorations: (state): DecorationSet | undefined => plugin.getState(state),
    },
    state: {
      apply: (tr, decorations): DecorationSet =>
        tr.docChanged ? alignDecorations(tr.doc) : decorations,
      init: (_config, { doc }): DecorationSet => alignDecorations(doc),
    },
  });
  return plugin;
}

function alignDecorations(doc: ProseMirrorNode): DecorationSet {
  const decorations: Array<Decoration> = [];
  doc.descendants((table, tablePos) => {
    if (!isTable(table)) {
      return !table.isTextblock;
    }
    const aligns = table
      .child(0)
      .children.map((cell) => cell.attrs["align"] as AlignType);
    if (aligns.every((align) => align === null)) {
      return false;
    }
    table.forEach((row, rowOffset, rowIndex) => {
      if (rowIndex === 0) {
        return;
      }
      row.forEach((cell, cellOffset, column) => {
        const align = aligns[column] as AlignType | undefined;
        if (typeof align === "string") {
          const pos = tablePos + 1 + rowOffset + 1 + cellOffset;
          decorations.push(
            Decoration.node(pos, pos + cell.nodeSize, { align }),
          );
        }
      });
    });
    return false;
  });
  return DecorationSet.create(doc, decorations);
}
