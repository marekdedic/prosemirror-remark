import { eastAsianWidth } from "get-east-asian-width";

// The number of columns a string takes up in a monospace font, for lining up a
// table's columns. A regex with a binary property, such as
// \p{Extended_Pictographic}, would fail to load in older Chrome.
export function displayWidth(value: string): number {
  let width = 0;
  for (const character of value) {
    if (!/^[\p{Cc}\p{M}]$/u.test(character)) {
      width += eastAsianWidth(character.codePointAt(0) ?? 0);
    }
  }
  return width;
}
