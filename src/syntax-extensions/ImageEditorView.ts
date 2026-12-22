import type { Node as ProseMirrorNode } from "prosemirror-model";
import type { EditorView } from "prosemirror-view";

import {
  type EditorState,
  Plugin,
  TextSelection,
  type Transaction,
} from "prosemirror-state";

import type { Texts } from "../texts";

import { ControlField, isCompositionKey } from "../utils/ControlField";
import { EditorPopover } from "../utils/EditorPopover";
import {
  type ImageAtSelection,
  imageAtSelection,
  type ImageAttrs,
  imageNodeType,
} from "../utils/imageAtSelection";
import {
  imageEditorKey,
  type ImageEditorState,
  type TrackedImage,
} from "../utils/imageEditorState";
import { setImageTransaction } from "../utils/imageTransaction";
import { lineEnding, lineEndingGlobal } from "../utils/lineEnding";
import { linkAtSelection, linkAttrs } from "../utils/linkRange";
import {
  normaliseHref,
  normaliseTitle,
  stripTypedHref,
} from "../utils/linkTransaction";
import { isLinkKey } from "../utils/modShortcut";
import { setOrRemoveAttribute } from "../utils/setOrRemoveAttribute";
import { uniqueId } from "../utils/uniqueId";
import { ImageView } from "./ImageView";
import { openLinkEditor } from "./LinkExtension";

interface ImageEditorMeta {
  deferred?: number | null;
  inserted?: number | null;
  loadedSrc?: string | null;
}

// The popover of each editor, for openImageEditor
const imageEditors = new WeakMap<EditorView, ImageEditorView>();

export class ImageEditorView extends EditorPopover {
  private readonly alt: ControlField;
  // The image whose URL is deferred, as of the last update, to show it when
  // the popover is destroyed
  private deferred: ProseMirrorNode | null = null;
  // The image at the selection, as of the last render. Only kept up to date
  // while the editor or the popover has the focus.
  private image: ImageAtSelection = { applies: false, image: null };
  // Where a linked image's link goes, as the popover's description
  private readonly linkedTo: HTMLElement;
  private readonly linkedToText: string;
  // Whether the plugin state holds an image this popover inserted while it
  // has had the focus
  private ownsInserted = false;
  private readonly src: ControlField;
  private readonly title: ControlField;

  public constructor(view: EditorView, texts: Texts) {
    super(view, "prosemirror-remark-image-editor", texts.imageEditor);
    // The editor may be in another window, e.g. an iframe
    const doc = view.dom.ownerDocument;

    this.src = new ControlField(view, {
      ariaLabel: texts.imageURLAriaLabel,
      attributes: {
        autocomplete: "off",
        dir: "ltr",
        inputmode: "url",
        placeholder: texts.imageURLPlaceholder,
        spellcheck: "false",
      },
      autosize: false,
      className: "prosemirror-remark-image-editor-src",
      commit: (value): boolean => this.setImage({ src: normaliseHref(value) }),
      current: (): string => this.currentAttr("src") ?? "",
      // As in the link popover's URL field
      filterInsertion: (data, inputType): string | null =>
        lineEnding.test(data) ||
        (inputType === "insertFromPaste" && data !== data.trim())
          ? normaliseHref(data)
          : null,
      label: texts.imageURL,
      onKeyDown: (e): void => {
        this.handleKeyDown(e, "src");
      },
      shows: (value): boolean =>
        normaliseHref(value) === (this.currentAttr("src") ?? ""),
      strip: stripTypedHref,
    });
    // Switching to another window leaves the field focused
    this.src.input.addEventListener("blur", () => {
      if (doc.hasFocus()) {
        this.loadSrc();
      }
    });
    this.alt = this.textField("alt", {
      ariaLabel: texts.imageAltAriaLabel,
      label: texts.imageAlt,
      placeholder: texts.imageAltPlaceholder,
    });
    this.title = this.textField("title", {
      ariaLabel: texts.imageTitleAriaLabel,
      label: texts.imageTitle,
      placeholder: texts.imageTitlePlaceholder,
    });

    this.linkedToText = texts.imageLinkedTo;
    this.linkedTo = doc.createElement("span");
    this.linkedTo.setAttribute(
      "class",
      "prosemirror-remark-image-editor-linked-to",
    );
    this.linkedTo.setAttribute(
      "id",
      uniqueId("prosemirror-remark-image-editor-linked-to"),
    );
    this.linkedTo.hidden = true;

    this.dom.appendChild(this.linkedTo);
    this.dom.appendChild(this.src.dom);
    this.dom.appendChild(this.alt.dom);
    this.dom.appendChild(this.title.dom);

    imageEditors.set(view, this);
    // An image deferred by a popover this one replaces, as when the plugin
    // views are recreated, would otherwise keep its old src
    this.loadSrc();
    this.render();
  }

  public static forView(view: EditorView): ImageEditorView | undefined {
    return imageEditors.get(view);
  }

  // An image whose URL was deferred shows it once the popover is gone, as when
  // the state is reconfigured without its plugin
  public override destroy(): void {
    if (imageEditors.get(this.view) === this) {
      imageEditors.delete(this.view);
    }
    // The state is already the new one, whose document may have changed, so
    // the image is found by its node. A state that still defers it keeps it
    // deferred until the new popover releases it.
    if (this.deferred !== null) {
      renderImage(this.view, this.deferred);
    }
    super.destroy();
  }

  // An image that's no longer deferred shows its URL. The node may not have
  // changed, and then its view isn't updated. That's done here rather than
  // after dispatching, as the app may apply the transaction later.
  public override update(_view?: EditorView, prevState?: EditorState): void {
    const state = imageEditorKey.getState(this.view.state);
    const prev =
      prevState === undefined ? undefined : imageEditorKey.getState(prevState);
    const released = prev?.deferredNode ?? null;
    // A new version of the same deferred image, as each keystroke makes,
    // releases nothing
    if (
      released !== null &&
      ((state?.deferredNode ?? null) === null || state?.hold !== prev?.hold)
    ) {
      renderImage(this.view, released);
    }
    this.deferred = state?.deferredNode ?? null;
    super.update();
  }

  protected anchor(state: EditorState): number {
    return this.image.image?.pos ?? state.selection.from;
  }

  protected applies(): boolean {
    return this.image.applies;
  }

  // Below the anchor's line
  protected override block(): undefined {
    return undefined;
  }

  protected clearTarget(): void {
    this.image = { applies: false, image: null };
  }

  protected findTarget(state: EditorState): void {
    this.image = imageAtSelection(state);
  }

  protected firstControl(): HTMLInputElement {
    return this.src.input;
  }

  // The image the popover inserted is no longer its own, and the image shows
  // its URL
  protected forget(): void {
    this.ownsInserted = false;
    this.loadSrc();
  }

  // The key is taken even without a link editor to open, as the browser would
  // otherwise move the focus to its search or address bar
  protected handleShortcut(e: KeyboardEvent): boolean {
    if (!isLinkKey(e)) {
      return false;
    }
    if (openLinkEditor()(this.view.state, undefined, this.view)) {
      this.returnFocus();
      openLinkEditor()(this.view.state, this.view.dispatch, this.view);
    }
    return true;
  }

  protected loses(active: Element | null): boolean {
    return (
      (active === this.alt.input || active === this.title.input) &&
      this.image.image === null
    );
  }

  protected renderFields(changed: boolean): void {
    if (changed) {
      this.renderLinkedTo();
    }
    this.src.render();
    this.alt.render();
    this.title.render();
    // Only the URL field inserts an image
    this.alt.input.disabled = this.image.image === null;
    this.title.input.disabled = this.image.image === null;
  }

  protected showsUnfocused(): boolean {
    return this.image.image !== null;
  }

  private currentAttr(name: keyof ImageAttrs): string | null {
    return (
      (this.image.image?.node.attrs[name] as string | null | undefined) ?? null
    );
  }

  private handleKeyDown(
    e: KeyboardEvent,
    field: "alt" | "src" | "title",
  ): void {
    const order = [this.src, this.alt, this.title];
    const index = order.indexOf(this[field]);
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp": {
        const next = order[index + (e.key === "ArrowDown" ? 1 : -1)] as
          ControlField | undefined;
        if (next !== undefined && !next.input.disabled) {
          e.preventDefault();
          next.input.focus();
        }
        break;
      }
      case "Enter":
      case "Escape":
        e.preventDefault();
        this.returnFocus();
        break;
      default:
    }
  }

  // Shows the URL of an image whose loading was deferred while it was typed.
  // That's done after the update, which this may be called from.
  private loadSrc(): void {
    queueMicrotask(() => {
      const pos =
        imageEditorKey.getState(this.view.state)?.deferred?.pos ?? null;
      if (this.destroyed || pos === null) {
        return;
      }
      this.view.dispatch(
        this.view.state.tr.setMeta(imageEditorKey, { deferred: null }),
      );
    });
  }

  private ownInserted(): number | null {
    return this.ownsInserted
      ? presentPos(imageEditorKey.getState(this.view.state)?.inserted)
      : null;
  }

  private renderLinkedTo(): void {
    const href =
      this.image.image === null
        ? null
        : linkAttrs(linkAtSelection(this.view.state).range).href;
    const linked = href !== null && href !== "";
    this.linkedTo.textContent = linked
      ? `${this.linkedToText} ${href}`.trim()
      : "";
    setOrRemoveAttribute(
      this.dom,
      "aria-describedby",
      linked ? this.linkedTo.id : null,
    );
  }

  private setImage(attrs: Partial<ImageAttrs>): boolean {
    const { state } = this.view;
    const { image } = this.image;
    // Clearing the URL of the image the popover inserted removes it, so that
    // typing a new URL inserts a new one
    if (attrs.src === "" && image?.pos === this.ownInserted()) {
      const tr = state.tr.delete(image.pos, image.pos + 1);
      tr.setSelection(TextSelection.create(tr.doc, image.pos));
      // The image stays tracked, as absent, so that an undo brings it back
      // still deferred and the popover's own
      this.view.dispatch(tr);
      return true;
    }
    const tr = setImageTransaction(state, attrs, this.image);
    if (tr === null) {
      return false;
    }
    if (!tr.docChanged) {
      return true;
    }
    const meta: ImageEditorMeta = {};
    const pos = image?.pos ?? tr.selection.from;
    if (image === null) {
      meta.inserted = pos;
      this.ownsInserted = true;
    }
    if (attrs.src !== undefined) {
      meta.deferred = pos;
      // An image already deferred keeps the src it showed before
      if (imageEditorKey.getState(state)?.deferredNode !== image?.node) {
        meta.loadedSrc =
          (image?.node.attrs["src"] as string | null | undefined) ?? null;
      }
    }
    this.view.dispatch(tr.setMeta(imageEditorKey, meta));
    return true;
  }

  // The alt text or title field. An input can't show line endings, so they're
  // shown as spaces, and kept until the field is edited.
  private textField(
    name: "alt" | "title",
    {
      ariaLabel,
      label,
      placeholder,
    }: { ariaLabel: string; label: string; placeholder: string },
  ): ControlField {
    return new ControlField(this.view, {
      ariaLabel,
      attributes: { autocomplete: "off", dir: "auto", placeholder },
      autosize: false,
      className: `prosemirror-remark-image-editor-${name}`,
      commit: (value): boolean =>
        this.image.image !== null &&
        this.setImage({ [name]: normaliseTitle(value) }),
      current: (): string =>
        this.currentAttr(name)?.replace(lineEndingGlobal, " ") ?? "",
      filterInsertion: (data): string | null =>
        lineEnding.test(data) ? data.replace(lineEndingGlobal, " ") : null,
      label,
      onKeyDown: (e): void => {
        this.handleKeyDown(e, name);
      },
      strip: (value): string => value,
    });
  }
}

// The popover, with the image it inserted and the image whose src isn't
// loaded yet, mapped through every change. The image's node view reads the
// latter.
export function imageEditorPlugin(texts: Texts): Plugin<ImageEditorState> {
  return new Plugin<ImageEditorState>({
    key: imageEditorKey,
    props: {
      // Enter on a selected image would replace it, as splitBlock deletes the
      // selection, and so may an input rule run on Enter. A keydown handler
      // runs before every plugin's handleKeyDown, which keymaps and input
      // rules use, whatever the order of the plugins. In an editable editor,
      // Enter is taken even when the popover can't take the focus.
      handleDOMEvents: {
        keydown: (view, event): boolean => {
          if (
            event.key !== "Enter" ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey ||
            isCompositionKey(event) ||
            !view.editable ||
            imageAtSelection(view.state).image === null
          ) {
            return false;
          }
          event.preventDefault();
          ImageEditorView.forView(view)?.focus();
          return true;
        },
      },
    },
    state: {
      apply: (tr, value): ImageEditorState => {
        const meta = tr.getMeta(imageEditorKey) as ImageEditorMeta | undefined;
        if (!tr.docChanged && meta === undefined) {
          return value;
        }
        const deferred =
          meta?.deferred === undefined
            ? mapTrackedImage(tr, value.deferred)
            : track(meta.deferred);
        return {
          deferred,
          deferredNode: imageAt(tr.doc, presentPos(deferred)),
          hold: meta?.loadedSrc === undefined ? value.hold : value.hold + 1,
          inserted:
            meta?.inserted === undefined
              ? mapTrackedImage(tr, value.inserted)
              : track(meta.inserted),
          loadedSrc:
            deferred === null
              ? null
              : meta?.loadedSrc === undefined
                ? value.loadedSrc
                : meta.loadedSrc,
        };
      },
      init: (): ImageEditorState => ({
        deferred: null,
        deferredNode: null,
        hold: 0,
        inserted: null,
        loadedSrc: null,
      }),
    },
    view: (view): ImageEditorView => new ImageEditorView(view, texts),
  });
}

function imageAt(
  doc: ProseMirrorNode,
  pos: number | null,
): ProseMirrorNode | null {
  const node = pos === null ? null : doc.nodeAt(pos);
  return node?.type === imageNodeType(doc.type.schema) ? node : null;
}

// A tracked image that's deleted keeps its position, and is present again
// only when a change inserts an image right there, as a redo or a replacement
// of the image does, not when another image ends up there
function mapTrackedImage(
  tr: Transaction,
  image: TrackedImage | null,
): TrackedImage | null {
  if (image === null) {
    return null;
  }
  if (image.present) {
    const { deletedAfter, pos } = tr.mapping.mapResult(image.pos, 1);
    if (!deletedAfter) {
      return { pos, present: true };
    }
  }
  // A deleted image, or one replaced as a whole, as by setNodeMarkup, which
  // counts as inserted at the same position and so stays the image
  const { pos } = tr.mapping.mapResult(image.pos, -1);
  return {
    pos,
    present:
      imageAt(tr.doc, pos) !== null &&
      tr.mapping.invert().mapResult(pos, 1).deletedAfter,
  };
}

function presentPos(image: TrackedImage | null | undefined): number | null {
  return image?.present === true ? image.pos : null;
}

function renderImage(view: EditorView, image: ProseMirrorNode): void {
  view.state.doc.descendants((node, pos) => {
    if (node === image) {
      ImageView.forDOM(view.nodeDOM(pos))?.render();
    }
    return node.isBlock;
  });
}

function track(pos: number | null): TrackedImage | null {
  return pos === null ? null : { pos, present: true };
}
