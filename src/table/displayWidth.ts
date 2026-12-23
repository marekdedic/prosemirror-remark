import { eastAsianWidth } from "get-east-asian-width";

// Two regional indicators (a flag), or a character extended by an emoji
// variation selector (with a keycap), by characters joined to it or by a skin
// tone, which is displayed on its own after anything but an emoji. Letters are
// left out, except for U+2139 (the information emoji), because Indic scripts
// use the joiner as well. A regex with a binary property, such as
// \p{Extended_Pictographic}, would fail to load in older Chrome.
const emojiSequence =
  /[\u{1f1e6}-\u{1f1ff}]{2}|[\d\p{P}\p{S}\u2139](?:\ufe0f\u20e3?|\u200d[\p{P}\p{S}]|(?<=\p{So})[\u{1f3fb}-\u{1f3ff}])+/gu;

// Control characters, format characters and combining marks, except for the
// Arabic and Kaithi signs that are format characters but are visible.
const zeroWidth =
  /^(?![\u0600-\u0605\u06dd\u0890\u0891\u08e2\u{110bd}\u{110cd}])[\p{Cc}\p{Cf}\p{M}]$/u;

// The number of columns a string takes up in a monospace font, for lining up a
// table's columns. Emoji that are a single character are East Asian wide.
export function displayWidth(value: string): number {
  let width = 0;
  for (const character of value.replace(emojiSequence, "  ")) {
    if (!zeroWidth.test(character)) {
      width += eastAsianWidth(character.codePointAt(0) ?? 0);
    }
  }
  return width;
}
