import { describe, expect, test } from "vitest";

import { TableExtension } from "../../src/table/TableExtension";
import { TableHeaderExtension } from "../../src/table/TableHeaderExtension";
import { createExtensionFixture } from "../utils/fixture";
import "../utils/matchers";
import { u } from "../utils/unist";

describe("TableHeaderExtension", () => {
  const fx = createExtensionFixture(new TableHeaderExtension(), [
    new TableExtension(),
  ]);

  test("handles the `tableCell` unist node", () => {
    expect(fx).toHandleUnistNode("tableCell");
  });

  test("provides the `table_header` ProseMirror node", () => {
    expect(fx).toProvideNode("table_header");
  });

  test("does not match a `tableCell` outside a header", () => {
    expect(fx).not.toMatchUnistNode(u("tableCell"));
  });

  test("does not match other nodes", () => {
    expect(fx).not.toMatchUnistNode({ type: "other" });
  });

  test("converts ProseMirror -> unist", () => {
    expect(fx).toConvertProseMirrorNode(
      (b) => b.th("a"),
      [u("tableCell", "a")],
    );
  });

  test("renders DOM", () => {
    expect(fx).toRenderDOM((b) => [b.th("a")], "<th>a</th>");
  });

  test("renders the alignment", () => {
    expect(fx).toRenderDOM(
      (b) => [b.th({ align: "center" }, "a")],
      '<th align="center">a</th>',
    );
  });

  test.each([["justify"], [1]])("doesn't allow the alignment %j", (align) => {
    expect(() => fx.schema.nodes["table_header"].create({ align })).toThrow(
      "Invalid column alignment",
    );
  });
});
