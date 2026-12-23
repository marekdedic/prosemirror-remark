import { expect, test } from "vitest";

import { displayWidth } from "../../src/table/displayWidth";

test.each([
  ["", 0],
  ["abc", 3],
  ["příliš", 6],
  ["漢字", 4],
  ["ｆｕ", 4],
  ["é", 1],
  ["a\u0007b\n", 2],
  ["𠀀", 2],
  ["\u{1F600}", 2],
  ["\u2764", 1],
  ["\u2764\uFE0F", 2],
  ["\u2764\uFE0F\u2764\uFE0F", 4],
  ["\u2139\uFE0F", 2],
  ["1\uFE0F\u20E3", 2],
  ["\u{1F44D}\u{1F3FD}", 2],
  ["\u261D\u{1F3FD}", 2],
  ["\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}", 2],
  ["\u{1F3C3}\u{1F3FD}\u200D\u2642\uFE0F", 2],
  ["\u{1F1E8}\u{1F1FF}\u{1F1E9}\u{1F1EA}", 4],
  ["\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}", 2],
  ["a \u{1F468}\u200D\u{1F4BB} b", 6],
  ["\u0915\u094D\u200D\u0937", 2],
  ["\u0645\u06CC\u200C\u062E", 3],
  ["a\u200Bb\u00AD", 2],
  ["\u{1F3FB}\u{1F3FC}\u{1F3FD}", 6],
  ["(\u{1F3FD})", 4],
  ["1\u{1F3FD}", 3],
  ["\u06DD", 1],
  ["\u0600\u0661", 2],
  ["\u{110BD}", 1],
])("the display width of %j is %i", (value, width) => {
  expect(displayWidth(value)).toBe(width);
});
