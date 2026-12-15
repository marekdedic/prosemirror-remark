import type { Node as ProseMirrorNode } from "prosemirror-model";

import { EditorState, NodeSelection } from "prosemirror-state";
import { type Extension, ProseMirrorUnified } from "prosemirror-unified";
import { afterEach, expect, test, vi } from "vitest";

import { GFMExtension } from "../src/GFMExtension";
import { HTMLExtension } from "../src/HTMLExtension";
import { MarkdownExtension } from "../src/MarkdownExtension";
import { LinkExtension } from "../src/syntax-extensions/LinkExtension";
import { setListSpread } from "../src/syntax-extensions/ListItemExtension";
import { isLoosenessForced } from "../src/utils/listSpread";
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

test.each([
  ["of kind 1", "<pre>a</pre>", false],
  ["of kind 2", "<!-- a -->", false],
  ["of kind 3", "<?a?>", false],
  ["of kind 4", "<!A>", false],
  ["of kind 5", "<![CDATA[a]]>", false],
  ["of kind 6", "<div>", false],
  ["of kind 7", "<span>", false],
  ["of unknown kind", "<1", true],
])(
  "HTML %s after a table in a tight list is separated only where needed",
  (_, value, separated) => {
    const pmu = new ProseMirrorUnified([
      new GFMExtension(),
      new HTMLExtension(),
    ]);
    const b = createBuilders(pmu.schema());
    const list = b.doc(
      b.ul(b.li(b.table(b.thr(b.th("a"))), b.html_block({ value }))),
    ) as unknown as ProseMirrorNode;

    expect(pmu.serialize(list)).toBe(
      `* | a |\n  | - |\n${separated ? "\n" : ""}  ${value}\n`,
    );
    expect(
      setListSpread(false)(
        EditorState.create({
          doc: list,
          selection: NodeSelection.create(list, 0),
        }),
      ),
    ).toBe(!separated);
  },
);

test.each([
  ["ending in", true],
  ["starting with", false],
])(
  "a heading %s HTML that spans lines after a table in a tight list is separated only where needed",
  (_, separated) => {
    const pmu = new ProseMirrorUnified([
      new GFMExtension(),
      new HTMLExtension(),
    ]);
    const b = createBuilders(pmu.schema());
    const html = b.html_inline({ value: '<a\nid="x">' });
    const list = b.doc(
      b.ul(
        b.li(
          b.table(b.thr(b.th("a"))),
          separated ? b.heading("h", html) : b.heading(html, "h"),
        ),
      ),
    ) as unknown as ProseMirrorNode;

    expect(isLoosenessForced(list.child(0))).toBe(separated);
    expect(pmu.parse(pmu.serialize(list)).child(0).attrs["spread"]).toBe(
      separated,
    );
  },
);

test("HTML that ends at a blank line is separated from a table after it", () => {
  const pmu = new ProseMirrorUnified([new GFMExtension(), new HTMLExtension()]);
  const b = createBuilders(pmu.schema());
  const list = b.doc(
    b.ul(
      { spread: true },
      b.li(b.html_block({ value: "<div>" }), b.table(b.thr(b.th("a")))),
      b.li(b.p("b")),
    ),
  ) as unknown as ProseMirrorNode;

  expect(pmu.parse(pmu.serialize(list))).toEqualProseMirrorNode(list);
});
