import type { EditorView } from "prosemirror-view";

import {
  type EditorState,
  Plugin,
  PluginKey,
  TextSelection,
  type Transaction,
} from "prosemirror-state";

import type { Texts } from "../texts";
import type { ControlField } from "../utils/ControlField";

import { EditorPopover } from "../utils/EditorPopover";
import { linkTextWritten } from "../utils/linkHrefSync";
import {
  insertedLinkRange,
  type LinkAtSelection,
  linkAtSelection,
  linkAttrs,
  type LinkAttrs,
  type TextRange,
} from "../utils/linkRange";
import {
  removeLinkTransaction,
  setInsertedLinkTransaction,
  setLinkTransaction,
} from "../utils/linkTransaction";
import { isLinkKey } from "../utils/modShortcut";
import { openableHref } from "../utils/openableHref";
import { textField, urlField } from "../utils/popoverFields";
import { setOrRemoveAttribute } from "../utils/setOrRemoveAttribute";

// The popover of each editor, for openLinkEditor
const linkEditors = new WeakMap<EditorView, LinkEditorView>();

// The popover's plugin, whose state is the text it inserted
const linkEditorKey = new PluginKey<TextRange | null>(
  "prosemirrorRemarkLinkEditor",
);

export class LinkEditorView extends EditorPopover {
  private readonly href: ControlField;
  // The link at the selection, as of the last render, which runs on every
  // update. Only kept up to date while the editor or the popover has the
  // focus.
  private link: LinkAtSelection = { applies: false, range: null };
  private readonly open: HTMLAnchorElement;
  // Whether the plugin state holds text this popover wrote while it has had
  // the focus
  private ownsInserted = false;
  private readonly remove: HTMLButtonElement;
  // After the popover has written a link's text, the text is selected so that
  // the selection stays in the link. Returning to the editor puts the caret
  // after it instead.
  private selectedText = false;
  private readonly title: ControlField;

  public constructor(view: EditorView, texts: Texts) {
    super(view, "prosemirror-remark-link-editor", texts.linkEditor);
    // The editor may be in another window, e.g. an iframe
    const doc = view.dom.ownerDocument;

    this.href = urlField(view, {
      ariaLabel: texts.linkURLAriaLabel,
      className: "prosemirror-remark-link-editor-href",
      commit: (href): boolean =>
        this.setLink({ href, title: this.currentTitle() }),
      current: (): string => this.currentHref(),
      label: texts.linkURL,
      onKeyDown: (e): void => {
        this.handleFieldKeyDown(e);
      },
      placeholder: texts.linkURLPlaceholder,
    });
    this.title = textField(view, {
      ariaLabel: texts.linkTitleAriaLabel,
      className: "prosemirror-remark-link-editor-title",
      // The href is kept as it is, including the null of an unresolved
      // reference, which the URL field shows as empty
      commit: (title): boolean =>
        this.link.range !== null &&
        this.setLink({
          href: this.link.range.mark.attrs["href"] as string | null,
          title,
        }),
      current: (): string | null => this.currentTitle(),
      label: texts.linkTitle,
      onKeyDown: (e): void => {
        this.handleFieldKeyDown(e);
      },
      placeholder: texts.linkTitlePlaceholder,
    });

    this.open = doc.createElement("a");
    this.open.setAttribute("class", "prosemirror-remark-link-editor-open");
    this.open.setAttribute("target", "_blank");
    this.open.setAttribute("rel", "noopener noreferrer");
    this.open.textContent = texts.linkOpen;

    this.remove = doc.createElement("button");
    this.remove.setAttribute("type", "button");
    this.remove.setAttribute("class", "prosemirror-remark-link-editor-remove");
    this.remove.textContent = texts.linkRemove;
    // Text the popover inserted loses only its own link, not that of an
    // identical link it merged with
    this.remove.addEventListener("click", () => {
      const { state } = this.view;
      const own = this.ownInserted();
      const inserted = own === null ? null : insertedLinkRange(state, own);
      const tr = removeLinkTransaction(
        state,
        inserted === null ? this.link : { applies: true, range: inserted },
      );
      if (tr !== null && this.view.editable) {
        this.dispatchLink(tr, false, own !== null);
      }
      this.returnFocus();
    });

    this.dom.appendChild(this.href.dom);
    this.dom.appendChild(this.title.dom);
    this.dom.appendChild(this.open);
    this.dom.appendChild(this.remove);

    linkEditors.set(view, this);
    this.render();
  }

  public static forView(view: EditorView): LinkEditorView | undefined {
    return linkEditors.get(view);
  }

  public override destroy(): void {
    if (linkEditors.get(this.view) === this) {
      linkEditors.delete(this.view);
    }
    super.destroy();
  }

  protected anchor(state: EditorState): number {
    return this.link.range?.from ?? state.selection.from;
  }

  protected applies(): boolean {
    return this.link.applies;
  }

  // Below the anchor's line
  protected override block(): undefined {
    return undefined;
  }

  protected clearTarget(): void {
    this.link = { applies: false, range: null };
  }

  protected override fields(): Array<ControlField> {
    return [this.href, this.title];
  }

  protected findTarget(state: EditorState): void {
    this.link = linkAtSelection(state);
  }

  protected firstControl(): HTMLInputElement {
    return this.href.input;
  }

  // Ends editing from the popover: the text it wrote is no longer its own.
  // The plugin state is left to the next write, so that this needn't dispatch.
  protected forget(): void {
    this.selectedText = false;
    this.ownsInserted = false;
  }

  protected handleShortcut(e: KeyboardEvent): boolean {
    if (!isLinkKey(e)) {
      return false;
    }
    this.returnFocus();
    return true;
  }

  protected loses(active: Element | null): boolean {
    return (
      (active === this.title.input && this.link.range === null) ||
      (active === this.remove && !this.removable()) ||
      (active === this.open && this.openHref() === null)
    );
  }

  protected renderFields(changed: boolean): void {
    if (changed) {
      this.renderLinkControls();
    }
    this.href.render();
    this.title.render();
    // A title needs a link, which only the URL field adds
    this.title.input.disabled = this.link.range === null;
  }

  protected override returnFocus(): void {
    const { selection } = this.view.state;
    if (this.selectedText && !selection.empty) {
      this.view.dispatch(
        this.view.state.tr.setSelection(
          TextSelection.create(this.view.state.doc, selection.to),
        ),
      );
    }
    this.selectedText = false;
    super.returnFocus();
  }

  protected showsUnfocused(): boolean {
    return this.link.range !== null;
  }

  private currentHref(): string {
    return linkAttrs(this.link.range).href ?? "";
  }

  private currentTitle(): string | null {
    return linkAttrs(this.link.range).title;
  }

  // With writes, the transaction wrote the href as text, which later edits
  // keep rewriting. With forget, it changed a link other than the text the
  // popover wrote.
  private dispatchLink(
    tr: Transaction,
    writes: boolean,
    forget: boolean,
  ): void {
    if (!tr.docChanged) {
      return;
    }
    if (writes) {
      tr.setMeta(linkTextWritten, true);
      this.selectedText = true;
      const { empty, from, to } = tr.selection;
      tr.setMeta(linkEditorKey, empty ? null : { from, to });
      this.ownsInserted = !empty;
    } else if (forget) {
      tr.setMeta(linkEditorKey, null);
      this.ownsInserted = false;
    }
    this.view.dispatch(tr);
  }

  // The href "Open" links to, if any
  private openHref(): string | null {
    return openableHref(
      linkAttrs(this.link.range).href,
      this.view.dom.ownerDocument.baseURI,
    );
  }

  // The text the popover inserted, while it's its own
  private ownInserted(): TextRange | null {
    return this.ownsInserted
      ? (linkEditorKey.getState(this.view.state) ?? null)
      : null;
  }

  // Whether Remove has anything to remove, as removeLink, which removes the
  // links in a selection that isn't one link too
  private removable(): boolean {
    return removeLinkTransaction(this.view.state, this.link) !== null;
  }

  private renderLinkControls(): void {
    this.remove.disabled = !this.removable();
    const href = this.openHref();
    setOrRemoveAttribute(this.open, "href", href);
    setOrRemoveAttribute(
      this.open,
      "aria-disabled",
      href === null ? "true" : null,
    );
  }

  private setLink(attrs: LinkAttrs): boolean {
    const { state } = this.view;
    const own = this.ownInserted();
    const inserted = own === null ? null : insertedLinkRange(state, own);
    if (inserted !== null) {
      const set = setInsertedLinkTransaction(state, inserted, attrs);
      if (set !== null) {
        this.dispatchLink(set.tr, set.writesText, false);
        return true;
      }
    }
    const set = setLinkTransaction(state, attrs, true, this.link);
    if (set === null) {
      return false;
    }
    this.dispatchLink(set.tr, set.writesText, own !== null);
    return true;
  }
}

export function hasLinkEditor(state: EditorState): boolean {
  return linkEditorKey.get(state) !== undefined;
}

// The popover, with the text it inserted as a link's href while it has the
// focus, mapped through every change. The text may merge with an identical
// link next to it, so it can't be told apart from that link's own text by the
// link range alone.
export function linkEditorPlugin(texts: Texts): Plugin<TextRange | null> {
  return new Plugin<TextRange | null>({
    key: linkEditorKey,
    state: {
      apply: (tr, value): TextRange | null => {
        const meta = tr.getMeta(linkEditorKey) as TextRange | null | undefined;
        if (meta !== undefined) {
          return meta;
        }
        if (value === null || !tr.docChanged) {
          return value;
        }
        const from = tr.mapping.map(value.from, 1);
        const to = tr.mapping.map(value.to, -1);
        return from < to ? { from, to } : null;
      },
      init: (): null => null,
    },
    view: (view): LinkEditorView => new LinkEditorView(view, texts),
  });
}
