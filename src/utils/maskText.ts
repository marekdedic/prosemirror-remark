import type { Node as ProseMirrorNode } from "prosemirror-model";

import { includesCodeMark } from "./hasCodeMark";
import { placeholder } from "./typedCode";

// These keep the length of the text, so that offsets still match positions

export function maskCodeMarks(
  doc: ProseMirrorNode,
  text: string,
  start: number,
  from: number,
): string {
  let masked = text;
  doc.nodesBetween(start, from, (node, pos) => {
    if (node.isText && includesCodeMark(node.marks)) {
      const codeStart = Math.max(pos - start, 0);
      const codeEnd = Math.min(pos + node.nodeSize, from) - start;
      masked =
        masked.slice(0, codeStart) +
        masked.slice(codeStart, codeEnd).replace(/[*\\_`~]/gu, placeholder) +
        masked.slice(codeEnd);
    }
  });
  return masked;
}

export function maskEscapes(text: string): string {
  return text.replace(/\\(?=[\p{P}\p{S}])\p{ASCII}/gu, (escape) =>
    escape === "\\\\" ? placeholder.repeat(2) : `\\${placeholder}`,
  );
}
