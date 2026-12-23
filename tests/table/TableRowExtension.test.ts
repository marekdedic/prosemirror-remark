import { describe, expect, test } from "vitest";

import { TableExtension } from "../../src/table/TableExtension";
import { TableRowExtension } from "../../src/table/TableRowExtension";
import { createExtensionFixture } from "../utils/fixture";
import "../utils/matchers";
import { u } from "../utils/unist";

describe("TableRowExtension", () => {
  const fx = createExtensionFixture(new TableRowExtension(), [
    new TableExtension(),
  ]);

  test("handles the `tableRow` unist node", () => {
    expect(fx).toHandleUnistNode("tableRow");
  });

  test("provides the `table_row` ProseMirror node", () => {
    expect(fx).toProvideNode("table_row");
  });

  test("matches a `tableRow` outside a header", () => {
    expect(fx).toMatchUnistNode(u("tableRow"));
  });

  test("does not match other nodes", () => {
    expect(fx).not.toMatchUnistNode({ type: "other" });
  });

  test("converts ProseMirror -> unist", () => {
    expect(fx).toConvertProseMirrorNode(
      (b) => b.tr(b.td("a")),
      [u("tableRow", u("tableCell", "a"))],
    );
  });

  test("renders DOM", () => {
    expect(fx).toRenderDOM((b) => [b.tr(b.td("a"))], "<tr><td>a</td></tr>");
  });
});
