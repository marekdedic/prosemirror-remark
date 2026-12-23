import type { Extension } from "prosemirror-unified";

import { NodeSelection, TextSelection } from "prosemirror-state";
import { describe, expect, test, vi } from "vitest";

import {
  ImageExtension,
  openImageEditor,
} from "../../src/image/ImageExtension";
import { LinkExtension, openLinkEditor } from "../../src/link/LinkExtension";
import { TableExtension } from "../../src/table/TableExtension";
import {
  type NodeViewFixture,
  pressKey,
  renderNodeView,
} from "../utils/node-view";

interface Layout {
  heights?: Partial<Record<Name, number>>;
  line: { left?: number; top: number };
  linkTop?: number;
  table?: { bottom: number; top: number };
}

type Name = "image" | "link" | "table";

const headingHeight = 10;
const lineHeight = 20;
const names: Array<Name> = ["table", "image", "link"];
const widths = { image: 300, link: 200, table: 400 };

function headings(fx: NodeViewFixture): Array<Name> {
  return names.filter(
    (name) =>
      popover(fx, name)?.querySelector<HTMLElement>(
        `.prosemirror-remark-${name}-editor-heading`,
      )?.hidden === false,
  );
}

function layOut(fx: NodeViewFixture, layout: Layout): void {
  const table = fx.view.dom.querySelector("table");
  vi.spyOn(fx.view.dom, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 500, 700),
  );
  if (table !== null && layout.table !== undefined) {
    const { bottom, top } = layout.table;
    vi.spyOn(table, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, top, 500, bottom - top),
    );
  }
  let tablePos = -1;
  fx.view.state.doc.forEach((node, offset) => {
    if (node.type.name === "table") {
      tablePos = offset;
    }
  });
  vi.spyOn(fx.view, "coordsAtPos").mockImplementation((pos) => {
    const { left = 0, top } =
      layout.table !== undefined && pos === tablePos
        ? { top: layout.table.top }
        : layout.linkTop !== undefined && pos < fx.view.state.selection.from
          ? { top: layout.linkTop }
          : layout.line;
    return { bottom: top + lineHeight, left, right: left, top };
  });
  for (const name of names) {
    const element = popover(fx, name);
    if (element !== null) {
      vi.spyOn(element, "getBoundingClientRect").mockImplementation(
        () =>
          new DOMRect(
            0,
            0,
            widths[name],
            (layout.heights?.[name] ?? 30) +
              (headings(fx).includes(name) ? headingHeight : 0),
          ),
      );
    }
  }
  document.body.dispatchEvent(new Event("scroll"));
}

function place(fx: NodeViewFixture, name: Name): [string, string] | null {
  const element = popover(fx, name);
  const prefix = `--prosemirror-remark-${name}-editor`;
  return element?.hidden === false
    ? [
        element.style.getPropertyValue(`${prefix}-x`),
        element.style.getPropertyValue(`${prefix}-y`),
      ]
    : null;
}

function popover(fx: NodeViewFixture, name: Name): HTMLElement | null {
  return (
    fx.view.dom.parentElement?.querySelector<HTMLElement>(
      `.prosemirror-remark-${name}-editor`,
    ) ?? null
  );
}

function render(
  markdown: string,
  extensions: Array<Extension> = [new ImageExtension(), new LinkExtension()],
): NodeViewFixture {
  const fx = renderNodeView(new TableExtension(), markdown, extensions);
  fx.view.focus();
  return fx;
}

function selectImage(fx: NodeViewFixture): void {
  fx.view.state.doc.descendants((node, pos) => {
    if (node.type.name === "image") {
      fx.editor.setSelection(NodeSelection.create(fx.view.state.doc, pos));
    }
  });
}

function selectLink(fx: NodeViewFixture): void {
  fx.view.state.doc.descendants((node, pos) => {
    if (node.isText && node.marks.some(({ type }) => type.name === "link")) {
      fx.editor.setSelection(TextSelection.create(fx.view.state.doc, pos + 1));
    }
  });
}

function shown(fx: NodeViewFixture): Array<Name> {
  return names.filter((name) => popover(fx, name)?.hidden === false);
}

const linkInTable = "| [link](https://a.test) | b |\n| - | - |\n| c | d |\n";
const imageInTable = "| ![alt](i.png) | b |\n| - | - |\n| c | d |\n";

describe("PopoverStack", () => {
  describe("focus", () => {
    test("keeps the other popovers while one has the focus", () => {
      const fx = render(linkInTable);
      selectLink(fx);

      expect(shown(fx)).toStrictEqual(["table", "link"]);

      fx.editor.command(openLinkEditor());

      expect(popover(fx, "link")?.contains(document.activeElement)).toBe(true);
      expect(shown(fx)).toStrictEqual(["table", "link"]);
    });

    test("keeps the popovers while the focus moves between them", () => {
      const fx = render(linkInTable);
      selectLink(fx);
      fx.editor.command(openLinkEditor());
      popover(fx, "table")
        ?.querySelector<HTMLElement>("button:enabled")
        ?.focus();

      expect(popover(fx, "table")?.contains(document.activeElement)).toBe(true);
      expect(shown(fx)).toStrictEqual(["table", "link"]);
    });

    test("hides the popovers once the focus leaves them all", () => {
      const fx = render(linkInTable);
      selectLink(fx);
      fx.editor.command(openLinkEditor());
      (document.activeElement as HTMLElement).blur();

      expect(shown(fx)).toStrictEqual([]);
    });

    test("adds the empty link popover to an image's with `Mod-k`", () => {
      const fx = render("![alt](i.png)\n");
      selectImage(fx);

      expect(shown(fx)).toStrictEqual(["image"]);

      fx.editor.command(openImageEditor());
      pressKey(document.activeElement ?? document.body, "k", { ctrlKey: true });

      expect(shown(fx)).toStrictEqual(["image", "link"]);

      pressKey(document.activeElement ?? document.body, "Escape");

      expect(fx.view.hasFocus()).toBe(true);
      expect(shown(fx)).toStrictEqual(["image"]);
    });
  });

  describe("placement", () => {
    test("keeps popovers that don't overlap where they are", () => {
      const fx = render(linkInTable);
      selectLink(fx);
      layOut(fx, {
        line: { left: 50, top: 300 },
        table: { bottom: 400, top: 200 },
      });

      expect(place(fx, "table")).toStrictEqual(["0px", "170px"]);
      expect(place(fx, "link")).toStrictEqual(["50px", "270px"]);
      expect(headings(fx)).toStrictEqual([]);
    });

    test("stacks overlapping popovers above the target, with headings", () => {
      const fx = render(linkInTable);
      selectLink(fx);
      layOut(fx, {
        line: { left: 50, top: 205 },
        table: { bottom: 400, top: 200 },
      });

      expect(place(fx, "table")).toStrictEqual(["50px", "125px"]);
      expect(place(fx, "link")).toStrictEqual(["50px", "165px"]);
      expect(headings(fx)).toStrictEqual(["table", "link"]);
    });

    test("keeps the widest popover within the editor", () => {
      const fx = render(linkInTable);
      selectLink(fx);
      layOut(fx, {
        line: { left: 250, top: 205 },
        table: { bottom: 400, top: 200 },
      });

      expect(place(fx, "table")?.[0]).toBe("100px");
      expect(place(fx, "link")?.[0]).toBe("100px");
    });

    test("stacks below the target when the whole stack doesn't fit above", () => {
      const fx = render(linkInTable);
      selectLink(fx);
      layOut(fx, {
        line: { top: 65 },
        table: { bottom: 400, top: 60 },
      });

      expect(place(fx, "table")?.[1]).toBe("85px");
      expect(place(fx, "link")?.[1]).toBe("125px");
    });

    test("stacks all three popovers above an image", () => {
      const fx = render(imageInTable);
      selectImage(fx);
      fx.editor.command(openLinkEditor());
      layOut(fx, {
        line: { top: 205 },
        table: { bottom: 400, top: 200 },
      });

      expect(names.map((name) => place(fx, name)?.[1])).toStrictEqual([
        "85px",
        "125px",
        "165px",
      ]);
    });

    test.each([100, -50])(
      "stacks a linked image's popovers at the image with the link starting at %i",
      (linkTop) => {
        const fx = render("[some text ![alt](i.png)](https://a.test)\n");
        selectImage(fx);
        fx.editor.command(openLinkEditor());
        layOut(fx, { line: { left: 50, top: 300 }, linkTop });

        expect(place(fx, "image")).toStrictEqual(["50px", "220px"]);
        expect(place(fx, "link")).toStrictEqual(["50px", "260px"]);
        expect(headings(fx)).toStrictEqual(["image", "link"]);
      },
    );

    test("stacks a linked image's popovers at the image in a table", () => {
      const fx = render(
        "| [some text ![alt](i.png)](https://a.test) | b |\n| - | - |\n| c | d |\n",
      );
      selectImage(fx);
      fx.editor.command(openLinkEditor());
      layOut(fx, {
        line: { top: 400 },
        linkTop: 205,
        table: { bottom: 500, top: 200 },
      });

      expect(place(fx, "table")?.[1]).toBe("170px");
      expect(place(fx, "image")?.[1]).toBe("320px");
      expect(place(fx, "link")?.[1]).toBe("360px");
      expect(headings(fx)).toStrictEqual(["image", "link"]);
    });

    test("takes in a popover that only the stack reaches", () => {
      const fx = render(imageInTable);
      selectImage(fx);
      fx.editor.command(openLinkEditor());
      layOut(fx, {
        line: { top: 240 },
        table: { bottom: 400, top: 200 },
      });

      expect(names.map((name) => place(fx, name)?.[1])).toStrictEqual([
        "120px",
        "160px",
        "200px",
      ]);
    });

    test("takes the headings away once the popovers no longer overlap", () => {
      const fx = render(linkInTable);
      selectLink(fx);
      layOut(fx, {
        line: { top: 205 },
        table: { bottom: 400, top: 200 },
      });
      fx.view.state.doc.descendants((node, pos) => {
        if (node.text === "d") {
          fx.editor.setSelection(pos);
        }
      });

      expect(shown(fx)).toStrictEqual(["table"]);
      expect(headings(fx)).toStrictEqual([]);
      expect(place(fx, "table")?.[1]).toBe("170px");
    });

    test("ends at the target's start in right-to-left popovers", () => {
      const fx = render(linkInTable);
      const parent = fx.view.dom.parentElement;
      parent?.style.setProperty("direction", "rtl");
      selectLink(fx);
      layOut(fx, {
        line: { left: 450, top: 205 },
        table: { bottom: 400, top: 200 },
      });

      const edges = (["table", "link"] as const).map(
        (name) => widths[name] - parseFloat(place(fx, name)?.[0] ?? ""),
      );

      expect(edges).toStrictEqual([450, 450]);
    });
  });

  test.each([
    ["image, link", [new ImageExtension(), new LinkExtension()]],
    ["link, image", [new LinkExtension(), new ImageExtension()]],
  ])(
    "orders the popovers in the DOM with the plugins ordered %s",
    (_, list) => {
      const fx = render("a\n", list);

      expect(
        Array.from(
          fx.view.dom.parentElement?.querySelectorAll("[role=group]") ?? [],
          ({ className }) => className,
        ).filter((className) =>
          /^prosemirror-remark-[a-z]+-editor$/u.test(className),
        ),
      ).toStrictEqual(names.map((name) => `prosemirror-remark-${name}-editor`));
    },
  );

  test("names the popovers in headings hidden from assistive technology", () => {
    const fx = render("a\n");
    const heading = popover(fx, "image")?.firstElementChild;

    expect(heading?.textContent).toBe("Image");
    expect(heading?.getAttribute("aria-hidden")).toBe("true");
  });
});
