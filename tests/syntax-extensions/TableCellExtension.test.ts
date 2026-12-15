import { describe, expect, test } from "vitest";

import { TableCellExtension } from "../../src/syntax-extensions/TableCellExtension";
import { TableExtension } from "../../src/syntax-extensions/TableExtension";
import { createExtensionFixture } from "../utils/fixture";
import "../utils/matchers";

describe("TableCellExtension", () => {
  const fx = createExtensionFixture(new TableCellExtension(), [
    new TableExtension(),
  ]);

  test("handles the `tableCell` unist node", () => {
    expect(fx).toHandleUnistNode("tableCell");
  });

  test("provides the `table_cell` ProseMirror node", () => {
    expect(fx).toProvideNode("table_cell");
  });

  test("matches a `tableCell` outside a header", () => {
    expect(fx).toMatchUnistNode({ children: [], type: "tableCell" });
  });

  test("does not match other nodes", () => {
    expect(fx).not.toMatchUnistNode({ type: "other" });
  });

  test("matches only its own ProseMirror node", () => {
    expect(fx).toMatchProseMirrorNode((b) => b.td("a"));
    expect(fx).not.toMatchProseMirrorNode((b) => b.th());
  });

  test("converts ProseMirror -> unist", () => {
    expect(fx).toConvertProseMirrorNode(
      (b) => b.td("a"),
      [{ children: [{ type: "text", value: "a" }], type: "tableCell" }],
    );
  });

  test("renders DOM", () => {
    expect(fx).toRenderDOM((b) => [b.td("a")], "<td>a</td>");
  });

  test.each([["colspan"], ["rowspan"]])("doesn't allow a %s", (name) => {
    expect(() => fx.schema.nodes["table_cell"].create({ [name]: 2 })).toThrow(
      "merged cells",
    );
  });
});
