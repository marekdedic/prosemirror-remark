import { htmlBlockNames, htmlRawNames } from "micromark-util-html-tag-name";

// The kind of a CommonMark HTML block (1-7), or `undefined` if unknown. A port
// of `htmlKind` in mdast-util-to-markdown, which it doesn't export.
export function htmlKind(html: string): number | undefined {
  const value = html.replace(/^[\t ]+/u, "");
  if (!value.startsWith("<")) {
    return undefined;
  }
  const next = value.charAt(1);
  if (next === "!") {
    const code = value.charAt(2);
    if (code === "-") {
      return 2;
    }
    if (code === "[") {
      return 5;
    }
    return /^[A-Za-z]$/u.test(code) ? 4 : undefined;
  }
  if (next === "?") {
    return 3;
  }
  const tag =
    /^<(?<closing>\/?)(?<name>[A-Za-z][-0-9A-Za-z]*)(?<selfClosing>\/?)/u.exec(
      value,
    );
  if (tag?.groups === undefined) {
    return undefined;
  }
  const name = tag.groups["name"].toLowerCase();
  if (
    tag.groups["closing"] === "" &&
    tag.groups["selfClosing"] === "" &&
    htmlRawNames.includes(name)
  ) {
    return 1;
  }
  return htmlBlockNames.includes(name) ? 6 : 7;
}
