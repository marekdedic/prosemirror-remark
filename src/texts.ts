/**
 * The text the editor's controls show or have read out. A field's or a group's
 * `…AriaLabel` is its accessible name when its visible label is `""`, as the
 * visible label names it otherwise. A table editor button's `…AriaLabel` is
 * always its accessible name, as its text is short and repeats in other groups.
 */
export interface Texts {
  codeBlockLanguage: string;
  codeBlockLanguageAriaLabel: string;
  codeBlockLanguagePlaceholder: string;
  codeBlockMeta: string;
  codeBlockMetaAriaLabel: string;
  codeBlockMetaPlaceholder: string;
  imageAlt: string;
  imageAltAriaLabel: string;
  imageAltPlaceholder: string;
  /** The image editor's accessible name, shown while it's stacked */
  imageEditor: string;
  /** Read out before the URL of a linked image's link */
  imageLinkedTo: string;
  imageTitle: string;
  imageTitleAriaLabel: string;
  imageTitlePlaceholder: string;
  imageURL: string;
  imageURLAriaLabel: string;
  imageURLPlaceholder: string;
  /** The link editor's accessible name, shown while it's stacked */
  linkEditor: string;
  linkOpen: string;
  linkRemove: string;
  /** The tooltip of "Remove" on a link that Markdown makes from the text itself */
  linkRemoveDisabled: string;
  linkTitle: string;
  linkTitleAriaLabel: string;
  linkTitlePlaceholder: string;
  linkURL: string;
  linkURLAriaLabel: string;
  linkURLPlaceholder: string;
  /** The table editor's alignment buttons' label */
  tableAlign: string;
  tableAlignAriaLabel: string;
  tableAlignCenter: string;
  tableAlignCenterAriaLabel: string;
  tableAlignLeft: string;
  tableAlignLeftAriaLabel: string;
  tableAlignNone: string;
  tableAlignNoneAriaLabel: string;
  tableAlignRight: string;
  tableAlignRightAriaLabel: string;
  /** The table editor's column buttons' label */
  tableColumn: string;
  tableColumnAddLeft: string;
  tableColumnAddLeftAriaLabel: string;
  tableColumnAddRight: string;
  tableColumnAddRightAriaLabel: string;
  tableColumnAriaLabel: string;
  tableColumnDelete: string;
  tableColumnDeleteAriaLabel: string;
  tableDelete: string;
  /** The table editor's accessible name, shown while it's stacked */
  tableEditor: string;
  /** The table editor's row buttons' label */
  tableRow: string;
  tableRowAddAbove: string;
  tableRowAddAboveAriaLabel: string;
  tableRowAddBelow: string;
  tableRowAddBelowAriaLabel: string;
  tableRowAriaLabel: string;
  tableRowDelete: string;
  tableRowDeleteAriaLabel: string;
}

const defaultTexts: Texts = {
  codeBlockLanguage: "Language:",
  codeBlockLanguageAriaLabel: "Language",
  codeBlockLanguagePlaceholder: "none",
  codeBlockMeta: "Meta:",
  codeBlockMetaAriaLabel: "Meta",
  codeBlockMetaPlaceholder: "none",
  imageAlt: "Alt text:",
  imageAltAriaLabel: "Alt text",
  imageAltPlaceholder: "none",
  imageEditor: "Image",
  imageLinkedTo: "Linked to:",
  imageTitle: "Title:",
  imageTitleAriaLabel: "Title",
  imageTitlePlaceholder: "none",
  imageURL: "URL:",
  imageURLAriaLabel: "URL",
  imageURLPlaceholder: "none",
  linkEditor: "Link",
  linkOpen: "Open",
  linkRemove: "Remove",
  linkRemoveDisabled: "Markdown always links this text",
  linkTitle: "Title:",
  linkTitleAriaLabel: "Title",
  linkTitlePlaceholder: "none",
  linkURL: "URL:",
  linkURLAriaLabel: "URL",
  linkURLPlaceholder: "none",
  tableAlign: "Align:",
  tableAlignAriaLabel: "Alignment",
  tableAlignCenter: "Center",
  tableAlignCenterAriaLabel: "Align center",
  tableAlignLeft: "Left",
  tableAlignLeftAriaLabel: "Align left",
  tableAlignNone: "None",
  tableAlignNoneAriaLabel: "Align none",
  tableAlignRight: "Right",
  tableAlignRightAriaLabel: "Align right",
  tableColumn: "Column:",
  tableColumnAddLeft: "Add left",
  tableColumnAddLeftAriaLabel: "Add column left",
  tableColumnAddRight: "Add right",
  tableColumnAddRightAriaLabel: "Add column right",
  tableColumnAriaLabel: "Column",
  tableColumnDelete: "Delete",
  tableColumnDeleteAriaLabel: "Delete column",
  tableDelete: "Delete table",
  tableEditor: "Table",
  tableRow: "Row:",
  tableRowAddAbove: "Add above",
  tableRowAddAboveAriaLabel: "Add row above",
  tableRowAddBelow: "Add below",
  tableRowAddBelowAriaLabel: "Add row below",
  tableRowAriaLabel: "Row",
  tableRowDelete: "Delete",
  tableRowDeleteAriaLabel: "Delete row",
};

// Without exactOptionalPropertyTypes, a key can be passed as undefined, e.g.
// from an i18n lookup that misses, and must keep its default
export function resolveTexts(texts: Partial<Texts> = {}): Texts {
  const resolved = { ...defaultTexts };
  for (const [key, text] of Object.entries<string | undefined>(texts)) {
    if (text !== undefined) {
      resolved[key as keyof Texts] = text;
    }
  }
  return resolved;
}
