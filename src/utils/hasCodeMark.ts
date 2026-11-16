import type { MarkType, Node as ProseMirrorNode } from "prosemirror-model";

// Whether content between from and to has a mark whose spec sets `code`
export function hasCodeMark(
  doc: ProseMirrorNode,
  from: number,
  to: number,
): boolean {
  return Object.values(doc.type.schema.marks).some(
    (type) => isCodeMarkType(type) && doc.rangeHasMark(from, to, type),
  );
}

export function isCodeMarkType(type: MarkType): boolean {
  return Boolean(type.spec.code);
}
