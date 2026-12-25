import type { EditorView } from "prosemirror-view";

import {
  type EditorState,
  Plugin,
  PluginKey,
  TextSelection,
  type Transaction,
} from "prosemirror-state";

import type { ControlField } from "../controls/ControlField";
import type { Texts } from "../texts";

import { EditorPopover } from "../controls/EditorPopover";
import { textField, urlField } from "../controls/popoverFields";
import { isLinkKey } from "../utils/keyboard";
import { renderElement } from "../utils/renderElement";
import { setOrRemoveAttribute } from "../utils/setOrRemoveAttribute";
import { linkTextWritten } from "./linkHrefSync";
import {
  insertedLinkRange,
  type LinkAtSelection,
  linkAtSelection,
  linkAttrs,
  type LinkAttrs,
  type TextRange,
} from "./linkRange";
import {
  removeLinkTransaction,
  setInsertedLinkTransaction,
  setLinkTransaction,
} from "./linkTransaction";
import { openableHref } from "./openableHref";

// The popover's plugin, whose state is the text it inserted
export const linkEditorKey = new PluginKey<TextRange | null>(
  "prosemirrorRemarkLinkEditor",
);

export class LinkEditorView extends EditorPopover<LinkAtSelection> {
  private readonly href: ControlField;
  private readonly open: HTMLAnchorElement;
  // Whether the plugin state holds text this popover wrote while it has had
  // the focus
  private ownsInserted = false;
  private readonly remove: HTMLButtonElement;
  private readonly removeDisabledText: string;
  // After the popover has written a link's text, the text is selected so that
  // the selection stays in the link. Returning to the editor puts the caret
  // after it instead.
  private selectedText = false;
  private readonly title: ControlField;

  public constructor(view: EditorView, texts: Texts) {
    super(view, "prosemirror-remark-link-editor", texts.linkEditor, (state) =>
      state === null ? { applies: false, range: null } : linkAtSelection(state),
    );
    this.href = urlField(view, {
      ariaLabel: texts.linkURLAriaLabel,
      className: "prosemirror-remark-link-editor-href",
      commit: (href): boolean =>
        this.setLink({ href, title: this.currentTitle() }),
      current: (): string => this.currentHref(),
      label: texts.linkURL,
      onKeyDown: this.handleFieldKeyDown,
      placeholder: texts.linkURLPlaceholder,
    });
    this.title = textField(view, {
      ariaLabel: texts.linkTitleAriaLabel,
      className: "prosemirror-remark-link-editor-title",
      // The href is kept as it is, including the null of an unresolved
      // reference, which the URL field shows as empty
      commit: (title): boolean =>
        this.target.range !== null &&
        this.setLink({
          href: this.target.range.mark.attrs["href"] as string | null,
          title,
        }),
      current: (): string | null => this.currentTitle(),
      label: texts.linkTitle,
      onKeyDown: this.handleFieldKeyDown,
      placeholder: texts.linkTitlePlaceholder,
    });

    this.open = renderElement(view, [
      "a",
      {
        class: "prosemirror-remark-link-editor-open",
        rel: "noopener noreferrer",
        target: "_blank",
      },
      texts.linkOpen,
    ]) as HTMLAnchorElement;

    this.removeDisabledText = texts.linkRemoveDisabled;
    this.remove = renderElement(view, [
      "button",
      { class: "prosemirror-remark-link-editor-remove", type: "button" },
      texts.linkRemove,
    ]) as HTMLButtonElement;
    this.remove.addEventListener("click", () => {
      const tr = this.removeTransaction();
      if (tr !== null && this.view.editable) {
        this.dispatchLink(tr, false, this.ownInserted() !== null);
      }
      this.returnFocus();
    });

    this.fields = [this.href, this.title];
    this.dom.append(this.href.dom, this.title.dom, this.open, this.remove);

    this.render();
  }

  protected anchor(state: EditorState): number {
    return this.target.range?.from ?? state.selection.from;
  }

  protected applies(): boolean {
    return this.target.applies;
  }

  protected firstControl(): HTMLInputElement {
    return this.href.input;
  }

  // Ends editing from the popover: the text it wrote is no longer its own.
  // The plugin state is left to the next write, so that this needn't dispatch.
  protected override forget(): void {
    this.selectedText = false;
    if (!this.ownsInserted) {
      return;
    }
    this.ownsInserted = false;
    // Remove applies to the whole link again. If the target isn't current, the
    // next render updates the controls anyway.
    if (this.isCurrent()) {
      this.renderLinkControls();
    }
  }

  protected override handleShortcut(e: KeyboardEvent): boolean {
    if (!isLinkKey(e)) {
      return false;
    }
    this.returnFocus();
    return true;
  }

  protected loses(active: Element | null): boolean {
    return (
      (active === this.title.input && this.target.range === null) ||
      (active === this.remove && this.removeTransaction() === null) ||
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
    this.title.input.disabled = this.target.range === null;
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
    return this.target.range !== null;
  }

  private currentHref(): string {
    return linkAttrs(this.target.range).href ?? "";
  }

  private currentTitle(): string | null {
    return linkAttrs(this.target.range).title;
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
      linkAttrs(this.target.range).href,
      this.view.dom.ownerDocument.baseURI,
    );
  }

  // The text the popover inserted, while it's its own
  private ownInserted(): TextRange | null {
    return this.ownsInserted
      ? (linkEditorKey.getState(this.view.state) ?? null)
      : null;
  }

  // What Remove does, if anything: the same as removeLink, which removes the
  // links in a selection that isn't one link too. But text the popover inserted
  // loses only its own link, not that of an identical link it merged with.
  private removeTransaction(): Transaction | null {
    const { state } = this.view;
    const own = this.ownInserted();
    const inserted = own === null ? null : insertedLinkRange(state, own);
    return removeLinkTransaction(
      state,
      inserted === null ? this.target : { applies: true, range: inserted },
    );
  }

  private renderLinkControls(): void {
    const removable = this.removeTransaction() !== null;
    this.remove.disabled = !removable;
    setOrRemoveAttribute(
      this.remove,
      "title",
      removable || this.target.range === null ? null : this.removeDisabledText,
    );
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
    const set = setLinkTransaction(state, attrs, true, this.target);
    if (set === null) {
      return false;
    }
    this.dispatchLink(set.tr, set.writesText, own !== null);
    return true;
  }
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
