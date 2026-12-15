import { expect, test } from "vitest";

import { displayWidth } from "../src/utils/displayWidth";

test.each([
  ["", 0],
  ["abc", 3],
  ["příliš", 6],
  ["漢字", 4],
  ["ｆｕ", 4],
  ["é", 1],
  ["a\u0007b\n", 2],
  ["𠀀", 2],
])("the display width of %j is %i", (value, width) => {
  expect(displayWidth(value)).toBe(width);
});
