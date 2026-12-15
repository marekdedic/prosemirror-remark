import type { AlignType } from "mdast";

export function isTableAlign(value: unknown): value is AlignType {
  return (
    value === null ||
    value === "center" ||
    value === "left" ||
    value === "right"
  );
}
