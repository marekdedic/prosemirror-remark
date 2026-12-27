import type {
  Mark,
  MarkType,
  Node as ProseMirrorNode,
  Schema,
} from "prosemirror-model";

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

export function hasCodeMarkType(schema: Schema): boolean {
  return Object.values(schema.marks).some(isCodeMarkType);
}

export function includesCodeMark(marks: ReadonlyArray<Mark>): boolean {
  return marks.some((mark) => isCodeMarkType(mark.type));
}

function isCodeMarkType(type: MarkType): boolean {
  return Boolean(type.spec.code);
}
