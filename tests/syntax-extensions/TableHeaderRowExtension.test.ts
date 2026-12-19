import { describe, expect, test } from "vitest";

import { TableExtension } from "../../src/syntax-extensions/TableExtension";
import { TableHeaderRowExtension } from "../../src/syntax-extensions/TableHeaderRowExtension";
import { createExtensionFixture } from "../utils/fixture";
import "../utils/matchers";

describe("TableHeaderRowExtension", () => {
  const fx = createExtensionFixture(new TableHeaderRowExtension(), [
    new TableExtension(),
  ]);

  test("handles the `tableRow` unist node", () => {
    expect(fx).toHandleUnistNode("tableRow");
  });

  test("provides the `table_header_row` ProseMirror node", () => {
    expect(fx).toProvideNode("table_header_row");
  });

  test("does not match a `tableRow` outside a header", () => {
    expect(fx).not.toMatchUnistNode({ children: [], type: "tableRow" });
  });

  test("does not match other nodes", () => {
    expect(fx).not.toMatchUnistNode({ type: "other" });
  });

  test("matches only its own ProseMirror node", () => {
    expect(fx).toMatchProseMirrorNode((b) => b.thr(b.th("a")));
    expect(fx).not.toMatchProseMirrorNode((b) => b.tr(b.td()));
  });

  test("converts ProseMirror -> unist", () => {
    expect(fx).toConvertProseMirrorNode(
      (b) => b.thr(b.th("a")),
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
    expect(fx).toRenderDOM((b) => [b.thr(b.th("a"))], "<tr><th>a</th></tr>");
  });
});
