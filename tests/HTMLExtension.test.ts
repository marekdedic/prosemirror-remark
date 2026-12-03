import type { Node as ProseMirrorNode } from "prosemirror-model";

import { type Extension, ProseMirrorUnified } from "prosemirror-unified";
import { afterEach, expect, test, vi } from "vitest";

import { GFMExtension } from "../src/GFMExtension";
import { HTMLExtension } from "../src/HTMLExtension";
import { MarkdownExtension } from "../src/MarkdownExtension";
import { LinkExtension } from "../src/syntax-extensions/LinkExtension";
import { createBuilders } from "./utils/fixture";

const markdown =
  '<p align="center">\n<img src="logo.png">\n</p>\n\n<!-- prettier-ignore -->\n\n* *a* <br> b\n';

afterEach(() => {
  vi.restoreAllMocks();
});

test.each<[string, Array<Extension>]>([
  ["after MarkdownExtension", [new MarkdownExtension(), new HTMLExtension()]],
  ["before MarkdownExtension", [new HTMLExtension(), new MarkdownExtension()]],
  ["after GFMExtension", [new GFMExtension(), new HTMLExtension()]],
  ["before GFMExtension", [new HTMLExtension(), new GFMExtension()]],
])("keeps raw HTML %s", (_, extensions) => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const pmu = new ProseMirrorUnified(extensions);
  const b = createBuilders(pmu.schema());

  const doc = pmu.parse(markdown);

  expect(doc).toEqualProseMirrorNode(
    b.doc(
      b.html_block({ value: '<p align="center">\n<img src="logo.png">\n</p>' }),
      b.html_block({ value: "<!-- prettier-ignore -->" }),
      b.ul(b.li(b.p(b.em("a"), " ", b.html_inline({ value: "<br>" }), " b"))),
    ) as unknown as ProseMirrorNode,
  );
  expect(pmu.serialize(doc)).toBe(markdown);
  expect(warn).not.toHaveBeenCalled();
});

test("keeps raw HTML in a heading", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const pmu = new ProseMirrorUnified([
    new MarkdownExtension(),
    new HTMLExtension(),
  ]);
  const b = createBuilders(pmu.schema());
  const source = '# Title <a name="x"></a>\n';

  const doc = pmu.parse(source);

  expect(doc).toEqualProseMirrorNode(
    b.doc(
      b.heading(
        { level: 1 },
        "Title ",
        b.html_inline({ value: '<a name="x">' }),
        b.html_inline({ value: "</a>" }),
      ),
    ) as unknown as ProseMirrorNode,
  );
  expect(pmu.serialize(doc)).toBe(source);
  expect(warn).not.toHaveBeenCalled();
});

test("keeps a configured extension listed before it", () => {
  const link = new LinkExtension({ editor: false });
  const pmu = new ProseMirrorUnified([
    new GFMExtension(),
    link,
    new HTMLExtension(),
  ]);

  expect(
    (
      pmu as unknown as {
        extensionManager: { extensions(): Array<Extension> };
      }
    ).extensionManager.extensions(),
  ).toContain(link);
});

test("MarkdownExtension drops raw HTML", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const pmu = new ProseMirrorUnified([new MarkdownExtension()]);

  expect(pmu.serialize(pmu.parse("<div>\n\na <br>\n"))).toBe("a&#x20;\n");
  expect(warn).toHaveBeenCalledWith(
    'Couldn\'t find any way to convert unist node of type "html" to a ProseMirror node.',
  );
});
