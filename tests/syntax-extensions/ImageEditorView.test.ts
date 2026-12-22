import type { Extension } from "prosemirror-unified";

import { closeHistory, history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import {
  EditorState,
  NodeSelection,
  Plugin,
  type Transaction,
} from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { describe, expect, test, vi } from "vitest";

import { CodeBlockExtension } from "../../src/syntax-extensions/CodeBlockExtension";
import {
  ImageExtension,
  openImageEditor,
} from "../../src/syntax-extensions/ImageExtension";
import { ItalicExtension } from "../../src/syntax-extensions/ItalicExtension";
import {
  LinkExtension,
  removeLink,
  setLink,
} from "../../src/syntax-extensions/LinkExtension";
import { UnorderedListExtension } from "../../src/syntax-extensions/UnorderedListExtension";
import { createTestProseMirrorUnified } from "../utils/fixture";
import {
  type NodeViewFixture,
  pasteText,
  pressKey,
  renderNodeView,
} from "../utils/node-view";

function altInput(fx: NodeViewFixture): HTMLInputElement {
  return control(
    fx,
    ".prosemirror-remark-image-editor-alt > input",
    HTMLInputElement,
  );
}

function control<T extends HTMLElement>(
  fx: NodeViewFixture,
  selector: string,
  elementType: new () => T,
): T {
  const element = popover(fx).querySelector(selector);
  if (!(element instanceof elementType)) {
    throw new Error(`The popover has no ${selector}`);
  }
  return element;
}

function description(fx: NodeViewFixture): string | null {
  const id = popover(fx).getAttribute("aria-describedby");
  return id === null
    ? null
    : (document.getElementById(id)?.textContent ?? null);
}

function image(fx: NodeViewFixture): HTMLImageElement | null {
  return fx.view.dom.querySelector("img:not(.ProseMirror-separator)");
}

function linkPopover(fx: NodeViewFixture): HTMLElement | null {
  return (
    fx.view.dom.parentElement?.querySelector(
      ".prosemirror-remark-link-editor",
    ) ?? null
  );
}

function popover(fx: NodeViewFixture): HTMLElement {
  const element = fx.view.dom.parentElement?.querySelector(
    ".prosemirror-remark-image-editor",
  );
  if (!(element instanceof HTMLElement)) {
    throw new Error("There's no image popover");
  }
  return element;
}

function render(
  markdown: string,
  selection: { node: number } | number,
  options: {
    editable?(): boolean;
    extension?: ImageExtension;
    others?: Array<Extension>;
  } = {},
): NodeViewFixture {
  const fx = renderNodeView(
    options.extension ?? new ImageExtension(),
    markdown,
    options.others ?? [],
    {
      ...(options.editable !== undefined && { editable: options.editable }),
      plugins: [history(), keymap({ "Mod-Shift-z": redo, "Mod-z": undo })],
    },
  );
  fx.view.focus();
  fx.editor.setSelection(
    typeof selection === "number"
      ? selection
      : NodeSelection.create(fx.view.state.doc, selection.node),
  );
  return fx;
}

function srcInput(fx: NodeViewFixture): HTMLInputElement {
  return control(
    fx,
    ".prosemirror-remark-image-editor-src > input",
    HTMLInputElement,
  );
}

function srcInputIn(place: Element): HTMLInputElement {
  const element = place.querySelector(
    ".prosemirror-remark-image-editor-src > input",
  );
  if (!(element instanceof HTMLInputElement)) {
    throw new Error("There's no URL field");
  }
  return element;
}

function titleInput(fx: NodeViewFixture): HTMLInputElement {
  return control(
    fx,
    ".prosemirror-remark-image-editor-title > input",
    HTMLInputElement,
  );
}

function type(field: HTMLInputElement, value: string): void {
  field.value = value;
  field.dispatchEvent(new InputEvent("input", { bubbles: true }));
}

const selected = 'a ![alt](https://a.test/i.png "T") b\n';

describe("ImageEditorView", () => {
  describe("rendering", () => {
    test("renders the popover after the editor", () => {
      const fx = render(selected, { node: 3 });

      expect(fx.view.dom.nextElementSibling).toBe(popover(fx));
      expect(popover(fx).getAttribute("role")).toBe("group");
      expect(popover(fx).getAttribute("aria-label")).toBe("Image");
    });

    test("labels the fields", () => {
      const fx = render(selected, { node: 3 });

      expect(
        Array.from(popover(fx).querySelectorAll("label"), (label) => [
          label.className,
          label.textContent,
        ]),
      ).toStrictEqual([
        ["prosemirror-remark-image-editor-src", "URL:"],
        ["prosemirror-remark-image-editor-alt", "Alt text:"],
        ["prosemirror-remark-image-editor-title", "Title:"],
      ]);
      expect(altInput(fx).placeholder).toBe("none");
    });

    test("renders the given texts", () => {
      const fx = render(
        selected,
        { node: 3 },
        {
          extension: new ImageExtension({
            texts: {
              imageAlt: "Popis:",
              imageAltPlaceholder: "žádný",
              imageEditor: "Obrázek",
              imageTitle: "Název:",
              imageTitlePlaceholder: "žádný",
              imageURL: "Adresa:",
              imageURLPlaceholder: "žádná",
            },
          }),
        },
      );

      expect(popover(fx).getAttribute("aria-label")).toBe("Obrázek");
      expect(
        Array.from(popover(fx).querySelectorAll("label"), (label) => [
          label.textContent,
          label.querySelector("input")?.placeholder,
          label.querySelector("input")?.hasAttribute("aria-label"),
        ]),
      ).toStrictEqual([
        ["Adresa:", "žádná", false],
        ["Popis:", "žádný", false],
        ["Název:", "žádný", false],
      ]);
    });

    test("names a field without a visible label by its aria label", () => {
      const fx = render(
        selected,
        { node: 3 },
        {
          extension: new ImageExtension({
            texts: {
              imageAlt: "",
              imageAltAriaLabel: "Popis",
              imageTitle: "",
              imageTitleAriaLabel: "Název",
              imageURL: "",
              imageURLAriaLabel: "Adresa",
            },
          }),
        },
      );

      expect(srcInput(fx).getAttribute("aria-label")).toBe("Adresa");
      expect(altInput(fx).getAttribute("aria-label")).toBe("Popis");
      expect(titleInput(fx).getAttribute("aria-label")).toBe("Název");
      expect(popover(fx).querySelectorAll("label > span")).toHaveLength(0);
    });

    test("shows the selected image's attributes without taking the focus", () => {
      const fx = render(selected, { node: 3 });

      expect(popover(fx).hidden).toBe(false);
      expect(srcInput(fx).value).toBe("https://a.test/i.png");
      expect(altInput(fx).value).toBe("alt");
      expect(titleInput(fx).value).toBe("T");
      expect(fx.view.hasFocus()).toBe(true);
    });

    test("shows line endings in the alt text as spaces", () => {
      const fx = render("![a\nb](i.png)\n", { node: 1 });

      expect(altInput(fx).value).toBe("a b");
    });

    test("is hidden at a caret", () => {
      expect(popover(render(selected, 2)).hidden).toBe(true);
    });

    test("hides when the image is no longer selected", () => {
      const fx = render(selected, { node: 3 });
      fx.editor.setSelection(2);

      expect(popover(fx).hidden).toBe(true);
    });

    test("hides when the editor loses the focus", () => {
      const fx = render(selected, { node: 3 });
      fx.view.dom.blur();

      expect(popover(fx).hidden).toBe(true);
    });

    test("is hidden in a read-only editor", () => {
      const fx = render(selected, { node: 3 }, { editable: () => false });

      expect(popover(fx).hidden).toBe(true);
    });

    test("is placed above the selected image", () => {
      const fx = render(selected, { node: 3 });
      vi.spyOn(popover(fx), "getBoundingClientRect").mockReturnValue(
        new DOMRect(0, 0, 100, 30),
      );
      const coords = vi.spyOn(fx.view, "coordsAtPos").mockReturnValue({
        bottom: 300,
        left: 0,
        right: 0,
        top: 100,
      });
      document.body.dispatchEvent(new Event("scroll"));

      expect(coords).toHaveBeenCalledWith(3, 1);
      expect(
        popover(fx).style.getPropertyValue(
          "--prosemirror-remark-image-editor-y",
        ),
      ).toBe("70px");
    });

    test("is placed below a tall image without room above it", () => {
      const fx = render(selected, { node: 3 });
      vi.spyOn(popover(fx), "getBoundingClientRect").mockReturnValue(
        new DOMRect(0, 0, 100, 30),
      );
      vi.spyOn(fx.view, "coordsAtPos").mockReturnValue({
        bottom: 220,
        left: 0,
        right: 0,
        top: 20,
      });
      document.body.dispatchEvent(new Event("scroll"));

      expect(
        popover(fx).style.getPropertyValue(
          "--prosemirror-remark-image-editor-y",
        ),
      ).toBe("220px");
    });

    test("is placed at the caret before an image is inserted", () => {
      const fx = render("a  b\n", 3);
      fx.editor.command(openImageEditor());
      const coords = vi.spyOn(fx.view, "coordsAtPos");
      document.body.dispatchEvent(new Event("scroll"));

      expect(coords).toHaveBeenCalledWith(3, 1);
    });

    test("isn't rendered with the editor turned off", () => {
      const fx = render(
        selected,
        { node: 3 },
        { extension: new ImageExtension({ editor: false }) },
      );

      expect(fx.view.dom.nextElementSibling).toBeNull();
      expect(fx.editor.command(openImageEditor())).toBe(false);
    });
  });

  describe("editing an image", () => {
    test("changes the URL as it's typed", () => {
      const fx = render(selected, { node: 3 });
      type(srcInput(fx), "b.png");

      expect(fx.markdown()).toBe('a ![alt](b.png "T") b');
    });

    test("changes the alt text as it's typed", () => {
      const fx = render(selected, { node: 3 });
      type(altInput(fx), "New");

      expect(fx.markdown()).toBe('a ![New](https://a.test/i.png "T") b');
      expect(image(fx)?.getAttribute("alt")).toBe("New");
    });

    test("removes an emptied title", () => {
      const fx = render(selected, { node: 3 });
      type(titleInput(fx), "");

      expect(fx.markdown()).toBe("a ![alt](https://a.test/i.png) b");
    });

    test("keeps an image with an emptied URL", () => {
      const fx = render(selected, { node: 3 });
      type(srcInput(fx), "");

      expect(fx.markdown()).toBe('a ![alt](<> "T") b');
    });

    test("trims a pasted URL", () => {
      const fx = render(selected, { node: 3 });
      srcInput(fx).select();
      pasteText(srcInput(fx), " b.png \n");

      expect(fx.markdown()).toBe('a ![alt](b.png "T") b');
    });

    test("keeps the image selected", () => {
      const fx = render(selected, { node: 3 });
      type(altInput(fx), "New");

      expect(fx.view.state.selection).toBeInstanceOf(NodeSelection);
      expect(fx.view.state.selection.from).toBe(3);
    });

    test("undoes in the editor's history", () => {
      const fx = render(selected, { node: 3 });
      type(altInput(fx), "New");

      expect(pressKey(altInput(fx), "z", { ctrlKey: true })).toBe(false);
      expect(fx.markdown()).toBe('a ![alt](https://a.test/i.png "T") b');
      expect(altInput(fx).value).toBe("alt");
    });
  });

  describe("deferred loading", () => {
    test("keeps showing the old URL while the URL is typed", () => {
      const fx = render(selected, { node: 3 });
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "h");
      type(srcInput(fx), "https://b.test/i.png");

      expect(image(fx)?.getAttribute("src")).toBe("https://a.test/i.png");
      expect(fx.markdown()).toBe('a ![alt](https://b.test/i.png "T") b');
    });

    test("loads the new URL once the URL field loses the focus", async () => {
      expect.assertions(1);

      const fx = render(selected, { node: 3 });
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "https://b.test/i.png");
      pressKey(srcInput(fx), "Enter");
      await Promise.resolve();

      expect(image(fx)?.getAttribute("src")).toBe("https://b.test/i.png");
    });

    test("loads the new URL when moving to another field", async () => {
      expect.assertions(1);

      const fx = render(selected, { node: 3 });
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "https://b.test/i.png");
      pressKey(srcInput(fx), "ArrowDown");
      await Promise.resolve();

      expect(image(fx)?.getAttribute("src")).toBe("https://b.test/i.png");
    });

    test("doesn't load an inserted image's URL until it's typed", async () => {
      expect.assertions(2);

      const fx = render("a  b\n", 3);
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "h");

      expect(image(fx)?.hasAttribute("src")).toBe(false);

      type(srcInput(fx), "i.png");
      pressKey(srcInput(fx), "Escape");
      await Promise.resolve();

      expect(image(fx)?.getAttribute("src")).toBe("i.png");
    });

    test("doesn't load a URL that's typed again by a redo", async () => {
      expect.assertions(2);

      const fx = render("a  b\n", 3);
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "i.png");
      pressKey(srcInput(fx), "z", { ctrlKey: true });
      pressKey(srcInput(fx), "z", { ctrlKey: true, shiftKey: true });

      expect(image(fx)?.hasAttribute("src")).toBe(false);

      pressKey(srcInput(fx), "Escape");
      await Promise.resolve();

      expect(image(fx)?.getAttribute("src")).toBe("i.png");
    });

    test("doesn't take an image after the undone one for it on a redo", () => {
      const fx = render("a ![](b.png)\n", 3);
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "i.png");
      pressKey(srcInput(fx), "z", { ctrlKey: true });
      pressKey(srcInput(fx), "z", { ctrlKey: true, shiftKey: true });

      expect(
        Array.from(
          fx.view.dom.querySelectorAll("img:not(.ProseMirror-separator)"),
          (img) => img.getAttribute("src"),
        ),
      ).toStrictEqual([null, "b.png"]);
    });

    test("keeps an image after an undone inserted one when its URL is cleared", () => {
      const fx = render("a ![](b.png)\n", 3);
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "i.png");
      pressKey(srcInput(fx), "z", { ctrlKey: true });
      fx.editor.setSelection(NodeSelection.create(fx.view.state.doc, 3));
      type(srcInput(fx), "");

      expect(fx.markdown()).toBe("a ![]()");
    });

    test("loads the URL in an app that applies transactions later", async () => {
      expect.assertions(2);

      const pmu = createTestProseMirrorUnified(new ImageExtension(), []);
      const pending: Array<Transaction> = [];
      let later = false;
      const place = document.body.appendChild(document.createElement("div"));
      const doc = pmu.parse(selected);
      const view = new EditorView(place, {
        dispatchTransaction: (tr): void => {
          if (later) {
            pending.push(tr);
          } else {
            view.updateState(view.state.apply(tr));
          }
        },
        nodeViews: pmu.nodeViews(),
        state: EditorState.create({
          doc,
          plugins: pmu.plugins(),
          selection: NodeSelection.create(doc, 3),
        }),
      });
      const img = (): Element | null =>
        view.dom.querySelector("img:not(.ProseMirror-separator)");
      const src = srcInputIn(place);
      view.focus();
      openImageEditor()(view.state, view.dispatch, view);
      type(src, "https://b.test/i.png");
      later = true;
      pressKey(src, "Escape");
      await Promise.resolve();

      expect(img()?.getAttribute("src")).toBe("https://a.test/i.png");

      later = false;
      for (const tr of pending.splice(0)) {
        view.updateState(view.state.apply(tr));
      }
      const loaded = img()?.getAttribute("src");
      view.destroy();
      place.remove();

      expect(loaded).toBe("https://b.test/i.png");
    });

    test("keeps showing the old URL in a view rebuilt while the URL is typed", () => {
      const fx = render(selected, { node: 3 });
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "https://b.test/i.png");
      const views = fx.view.props.nodeViews ?? {};
      fx.view.setProps({
        nodeViews: {
          ...views,
          image: (...args) => views["image"](...args),
        },
      });

      expect(image(fx)?.getAttribute("src")).toBe("https://a.test/i.png");
    });

    test("keeps deferring an image that other code replaces", () => {
      const fx = render(selected, { node: 3 });
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "https://b.test/i.png");
      const node = fx.view.state.doc.nodeAt(3);
      fx.view.dispatch(
        fx.view.state.tr.setNodeMarkup(3, undefined, {
          ...node?.attrs,
          alt: "x",
        }),
      );

      expect(image(fx)?.getAttribute("alt")).toBe("x");
      expect(image(fx)?.getAttribute("src")).toBe("https://a.test/i.png");
    });

    test("keeps deferring a cleared inserted image that an undo brings back", () => {
      const fx = render("a  b\n", 3);
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "https://a.te");
      fx.view.dispatch(closeHistory(fx.view.state.tr));
      type(srcInput(fx), "");
      pressKey(srcInput(fx), "z", { ctrlKey: true });

      expect(fx.markdown()).toBe("a ![](https://a.te) b");
      expect(image(fx)?.hasAttribute("src")).toBe(false);

      type(srcInput(fx), "");

      expect(fx.markdown()).toBe("a  b");
    });

    test("doesn't show another image's URL in a view moved to the deferred image", () => {
      const fx = render("![c](c.png)![a](a.png)\n", { node: 2 });
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "b.png");
      fx.view.dispatch(
        fx.view.state.tr.delete(1, 2).setNodeAttribute(1, "src", "d.png"),
      );

      expect(image(fx)?.getAttribute("src")).toBe("a.png");
    });

    test("loads the URL when the popover is removed in a change that moves the image", () => {
      const fx = render(selected, { node: 3 });
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "https://b.test/i.png");
      const { state } = fx.view;
      fx.view.updateState(
        state.apply(state.tr.insertText("xx", 1)).reconfigure({
          plugins: state.plugins.filter(
            (plugin) =>
              !(plugin as unknown as { key: string }).key.startsWith(
                "prosemirrorRemarkImageEditor",
              ),
          ),
        }),
      );

      expect(image(fx)?.getAttribute("src")).toBe("https://b.test/i.png");
    });

    test("loads the URL when the state is replaced", () => {
      const fx = render(selected, { node: 3 });
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "https://b.test/i.png");
      fx.view.updateState(
        EditorState.create({
          doc: fx.view.state.doc,
          plugins: [...fx.view.state.plugins],
        }),
      );

      expect(image(fx)?.getAttribute("src")).toBe("https://b.test/i.png");
    });

    test("doesn't search the document while a deferred image is edited", () => {
      const fx = render(selected, { node: 3 });
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "https://b.test/i");
      const descendants = vi.spyOn(
        Object.getPrototypeOf(fx.view.state.doc) as {
          descendants(): void;
        },
        "descendants",
      );
      type(srcInput(fx), "https://b.test/i.png");
      pressKey(srcInput(fx), "ArrowDown");
      type(altInput(fx), "New");

      expect(descendants).not.toHaveBeenCalled();
    });

    test("loads the URL when the popover is removed", () => {
      const fx = render(selected, { node: 3 });
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "https://b.test/i.png");
      fx.view.updateState(
        fx.view.state.reconfigure({
          plugins: fx.view.state.plugins.filter(
            (plugin) =>
              !(plugin as unknown as { key: string }).key.startsWith(
                "prosemirrorRemarkImageEditor",
              ),
          ),
        }),
      );

      expect(image(fx)?.getAttribute("src")).toBe("https://b.test/i.png");
    });

    test("loads the URL when the popover is recreated", async () => {
      expect.assertions(1);

      const fx = render(selected, { node: 3 });
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "https://b.test/i.png");
      fx.view.updateState(
        fx.view.state.reconfigure({
          plugins: [...fx.view.state.plugins, new Plugin({})],
        }),
      );
      await Promise.resolve();

      expect(image(fx)?.getAttribute("src")).toBe("https://b.test/i.png");
    });

    test("keeps deferring when content before the image is removed in the same change", () => {
      const fx = render(
        "*ab*![alt](a.png)\n",
        { node: 3 },
        {
          others: [new ItalicExtension()],
        },
      );
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "b.png");
      fx.view.dispatch(
        fx.view.state.tr.delete(1, 3).setNodeAttribute(1, "src", "c.png"),
      );

      expect(image(fx)?.getAttribute("src")).toBe("a.png");
    });

    test("updates an image that isn't deferred when content before it is removed in the same change", () => {
      const fx = render(
        "*ab*![alt](a.png) ![x](x.png)\n",
        { node: 3 },
        {
          others: [new ItalicExtension()],
        },
      );
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "b.png");
      fx.view.dispatch(
        fx.view.state.tr.delete(1, 3).setNodeAttribute(3, "src", "y.png"),
      );

      expect(
        fx.view.dom
          .querySelectorAll("img:not(.ProseMirror-separator)")
          .item(1)
          .getAttribute("src"),
      ).toBe("y.png");
    });

    test("keeps the clipboard's URL current", () => {
      const fx = render(selected, { node: 3 });
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "https://b.test/i.png");

      expect(
        fx.view.serializeForClipboard(fx.view.state.selection.content()).dom
          .innerHTML,
      ).toContain('src="https://b.test/i.png"');
    });
  });

  describe("inserting an image", () => {
    test("`Enter` on a selected image focuses the URL field", () => {
      const fx = render(selected, { node: 3 });

      expect(pressKey(fx.view.dom, "Enter")).toBe(false);
      expect(document.activeElement).toBe(srcInput(fx));
      expect([
        srcInput(fx).selectionStart,
        srcInput(fx).selectionEnd,
      ]).toStrictEqual([0, 20]);
      expect(fx.markdown()).toBe('a ![alt](https://a.test/i.png "T") b');
    });

    test("`Enter` keeps a selected image when the popover can't take the focus", () => {
      const fx = render(selected, { node: 3 });
      vi.spyOn(srcInput(fx), "focus").mockImplementation(() => undefined);

      expect(pressKey(fx.view.dom, "Enter")).toBe(false);
      expect(fx.markdown()).toBe('a ![alt](https://a.test/i.png "T") b');
    });

    test("`Enter` on a selected image in a list item doesn't split the item", () => {
      const fx = render(
        "* a ![alt](i.png) b\n",
        { node: 5 },
        {
          others: [new UnorderedListExtension()],
        },
      );

      expect(pressKey(fx.view.dom, "Enter")).toBe(false);
      expect(document.activeElement).toBe(srcInput(fx));
      expect(fx.markdown()).toBe("* a ![alt](i.png) b");
    });

    test("`Enter` replayed after a DOM change focuses the URL field", () => {
      const fx = render(selected, { node: 3 });
      const event = new KeyboardEvent("keydown", { key: "Enter" });

      expect(fx.view.someProp("handleKeyDown", (f) => f(fx.view, event))).toBe(
        true,
      );
      expect(document.activeElement).toBe(srcInput(fx));
      expect(fx.markdown()).toBe('a ![alt](https://a.test/i.png "T") b');
    });

    test("an app's `Enter` binding comes before the one for a selected image", () => {
      const enter = vi.fn<() => boolean>(() => true);
      const fx = renderNodeView(new ImageExtension(), selected, [], {
        plugins: [keymap({ Enter: enter })],
      });
      fx.view.focus();
      fx.editor.setSelection(NodeSelection.create(fx.view.state.doc, 3));

      expect(pressKey(fx.view.dom, "Enter")).toBe(false);
      expect(enter).toHaveBeenCalledTimes(1);
      expect(document.activeElement).not.toBe(srcInput(fx));
      expect(fx.markdown()).toBe('a ![alt](https://a.test/i.png "T") b');
    });

    test("leaves `Enter` on a selected image alone in a read-only editor", () => {
      const fx = render(selected, { node: 3 }, { editable: () => false });

      expect(pressKey(fx.view.dom, "Enter")).toBe(true);
    });

    test("opens at a caret with empty fields", () => {
      const fx = render("a  b\n", 3);

      expect(fx.editor.command(openImageEditor())).toBe(true);
      expect(popover(fx).hidden).toBe(false);
      expect(document.activeElement).toBe(srcInput(fx));
      expect(srcInput(fx).value).toBe("");
      expect(altInput(fx).disabled).toBe(true);
      expect(titleInput(fx).disabled).toBe(true);
    });

    test("inserts an image on the first edit and selects it", () => {
      const fx = render("a  b\n", 3);
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "h");
      type(srcInput(fx), "i.png");

      expect(fx.markdown()).toBe("a ![](i.png) b");
      expect(fx.view.state.selection).toBeInstanceOf(NodeSelection);
      expect(altInput(fx).disabled).toBe(false);

      pressKey(srcInput(fx), "ArrowDown");
      type(altInput(fx), "Alt");

      expect(fx.markdown()).toBe("a ![Alt](i.png) b");
    });

    test("leaves the document unchanged when closed without an edit", () => {
      const fx = render("a  b\n", 3);
      fx.editor.command(openImageEditor());
      pressKey(srcInput(fx), "Escape");

      expect(fx.markdown()).toBe("a  b");
      expect(fx.view.hasFocus()).toBe(true);
      expect(popover(fx).hidden).toBe(true);
    });

    test("removes an inserted image when its URL is cleared, and keeps the focus", () => {
      const fx = render("a  b\n", 3);
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "h");
      type(srcInput(fx), "");

      expect(fx.markdown()).toBe("a  b");
      expect(document.activeElement).toBe(srcInput(fx));
      expect(popover(fx).hidden).toBe(false);

      type(srcInput(fx), "x");

      expect(fx.markdown()).toBe("a ![](x) b");
    });

    test("keeps the image selected when closed", () => {
      const fx = render("a  b\n", 3);
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "i.png");
      pressKey(srcInput(fx), "Enter");

      expect(fx.view.hasFocus()).toBe(true);
      expect(fx.view.state.selection).toBeInstanceOf(NodeSelection);
      expect(popover(fx).hidden).toBe(false);
    });

    test("moves the focus to the URL when undoing the image disables the alt text", async () => {
      expect.assertions(3);

      const fx = render("a  b\n", 3);
      fx.editor.command(openImageEditor());
      type(srcInput(fx), "i.png");
      pressKey(srcInput(fx), "ArrowDown");
      pressKey(altInput(fx), "z", { ctrlKey: true });
      await Promise.resolve();

      expect(fx.markdown()).toBe("a  b");
      expect(altInput(fx).disabled).toBe(true);
      expect(document.activeElement).toBe(srcInput(fx));
    });

    test("doesn't open in a code block", () => {
      const fx = render("```\ncode\n```\n", 2, {
        others: [new CodeBlockExtension()],
      });

      expect(fx.editor.command(openImageEditor())).toBe(false);
      expect(popover(fx).hidden).toBe(true);
    });

    test("doesn't open in a read-only editor", () => {
      const fx = render("a  b\n", 3, { editable: () => false });

      expect(fx.editor.command(openImageEditor())).toBe(false);
    });
  });

  describe("keys", () => {
    test.each(["Escape", "Enter"])(
      "`%s` returns the focus to the editor",
      (key) => {
        const fx = render(selected, { node: 3 });
        fx.editor.command(openImageEditor());
        pressKey(srcInput(fx), key);

        expect(fx.view.hasFocus()).toBe(true);
        expect(fx.view.state.selection.from).toBe(3);
      },
    );

    test("takes `Mod-k` without a link editor, keeping the focus", () => {
      const fx = render(selected, { node: 3 });
      fx.editor.command(openImageEditor());

      expect(pressKey(srcInput(fx), "k", { ctrlKey: true })).toBe(false);
      expect(document.activeElement).toBe(srcInput(fx));
    });

    test("`ArrowDown` and `ArrowUp` move between the fields", () => {
      const fx = render(selected, { node: 3 });
      fx.editor.command(openImageEditor());
      pressKey(srcInput(fx), "ArrowDown");

      expect(document.activeElement).toBe(altInput(fx));

      pressKey(altInput(fx), "ArrowDown");

      expect(document.activeElement).toBe(titleInput(fx));

      pressKey(titleInput(fx), "ArrowDown");

      expect(document.activeElement).toBe(titleInput(fx));

      pressKey(titleInput(fx), "ArrowUp");
      pressKey(altInput(fx), "ArrowUp");

      expect(document.activeElement).toBe(srcInput(fx));
    });
  });

  describe("linked images", () => {
    const linked = "[![alt](i.png)](https://a.test)\n";

    test("shows both popovers on a selected linked image", () => {
      const fx = render(linked, { node: 1 }, { others: [new LinkExtension()] });

      expect(popover(fx).hidden).toBe(false);
      expect(linkPopover(fx)?.hidden).toBe(false);
      expect(fx.view.hasFocus()).toBe(true);
    });

    test("shows only the image popover with the link editor turned off", () => {
      const fx = render(
        linked,
        { node: 1 },
        { others: [new LinkExtension({ editor: false })] },
      );

      expect(popover(fx).hidden).toBe(false);
      expect(linkPopover(fx)).toBeNull();
      expect(description(fx)).toBe("Linked to: https://a.test");
    });

    test("describes the image popover by the link, following its changes", () => {
      const fx = render(linked, { node: 1 }, { others: [new LinkExtension()] });

      expect(description(fx)).toBe("Linked to: https://a.test");

      fx.editor.command(setLink({ href: "https://b.test" }));

      expect(description(fx)).toBe("Linked to: https://b.test");

      fx.editor.command(removeLink());

      expect(description(fx)).toBeNull();
    });

    test.each(["![alt](i.png)\n", "[![alt](i.png)](<>)\n"])(
      "doesn't describe the image popover on %j",
      (markdown) => {
        const fx = render(
          markdown,
          { node: 1 },
          { others: [new LinkExtension()] },
        );

        expect(popover(fx).hidden).toBe(false);
        expect(description(fx)).toBeNull();
      },
    );

    test("translates the description", () => {
      const fx = render(
        linked,
        { node: 1 },
        {
          extension: new ImageExtension({
            texts: { imageLinkedTo: "Odkazuje na:" },
          }),
          others: [new LinkExtension()],
        },
      );

      expect(description(fx)).toBe("Odkazuje na: https://a.test");
    });

    test("shows the link popover on a selected linked image with the image editor turned off", () => {
      const fx = renderNodeView(new ImageExtension({ editor: false }), linked, [
        new LinkExtension(),
      ]);
      fx.view.focus();
      fx.editor.setSelection(NodeSelection.create(fx.view.state.doc, 1));

      expect(linkPopover(fx)?.hidden).toBe(false);
    });

    test("`Mod-k` in the image popover focuses the link popover", () => {
      const fx = render(linked, { node: 1 }, { others: [new LinkExtension()] });
      fx.editor.command(openImageEditor());
      pressKey(srcInput(fx), "k", { ctrlKey: true });

      expect(linkPopover(fx)?.hidden).toBe(false);
      expect(linkPopover(fx)?.contains(document.activeElement)).toBe(true);
      expect(popover(fx).hidden).toBe(false);
    });
  });
});
