import { describe, expect, test } from "vitest";

import { TableExtension } from "../../src/syntax-extensions/TableExtension";
import { TableRowExtension } from "../../src/syntax-extensions/TableRowExtension";
import { createExtensionFixture } from "../utils/fixture";
import "../utils/matchers";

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
    expect(fx).toMatchUnistNode({ children: [], type: "tableRow" });
  });

  test("does not match other nodes", () => {
    expect(fx).not.toMatchUnistNode({ type: "other" });
  });

  test("matches only its own ProseMirror node", () => {
    expect(fx).toMatchProseMirrorNode((b) => b.tr(b.td("a")));
    expect(fx).not.toMatchProseMirrorNode((b) => b.thr(b.th()));
  });

  test("converts ProseMirror -> unist", () => {
    expect(fx).toConvertProseMirrorNode(
      (b) => b.tr(b.td("a")),
      [
        {
          children: [
            { children: [{ type: "text", value: "a" }], type: "tableCell" },
          ],
          type: "tableRow",
        },
      ],
    );
  });

  test("renders DOM", () => {
    expect(fx).toRenderDOM((b) => [b.tr(b.td("a"))], "<tr><td>a</td></tr>");
  });
});
