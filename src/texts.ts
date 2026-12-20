/**
 * The text the editor's controls show or have read out. A field's `…AriaLabel`
 * is its accessible name when its visible label is `""`, as the visible label
 * names it otherwise.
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
  /** The image editor's accessible name */
  imageEditor: string;
  imageTitle: string;
  imageTitleAriaLabel: string;
  imageTitlePlaceholder: string;
  imageURL: string;
  imageURLAriaLabel: string;
  imageURLPlaceholder: string;
  /** The link editor's accessible name */
  linkEditor: string;
  linkOpen: string;
  linkRemove: string;
  linkTitle: string;
  linkTitleAriaLabel: string;
  linkTitlePlaceholder: string;
  linkURL: string;
  linkURLAriaLabel: string;
  linkURLPlaceholder: string;
  /** The table editor's group of alignment buttons' accessible name */
  tableAlign: string;
  tableAlignCenter: string;
  tableAlignLeft: string;
  tableAlignNone: string;
  tableAlignRight: string;
  tableColumnAddLeft: string;
  tableColumnAddRight: string;
  tableColumnDelete: string;
  tableDelete: string;
  /** The table editor's accessible name */
  tableEditor: string;
  tableRowAddAbove: string;
  tableRowAddBelow: string;
  tableRowDelete: string;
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
  imageTitle: "Title:",
  imageTitleAriaLabel: "Title",
  imageTitlePlaceholder: "none",
  imageURL: "URL:",
  imageURLAriaLabel: "URL",
  imageURLPlaceholder: "none",
  linkEditor: "Link",
  linkOpen: "Open",
  linkRemove: "Remove",
  linkTitle: "Title:",
  linkTitleAriaLabel: "Title",
  linkTitlePlaceholder: "none",
  linkURL: "URL:",
  linkURLAriaLabel: "URL",
  linkURLPlaceholder: "none",
  tableAlign: "Alignment",
  tableAlignCenter: "Center",
  tableAlignLeft: "Left",
  tableAlignNone: "None",
  tableAlignRight: "Right",
  tableColumnAddLeft: "Add column left",
  tableColumnAddRight: "Add column right",
  tableColumnDelete: "Delete column",
  tableDelete: "Delete table",
  tableEditor: "Table",
  tableRowAddAbove: "Add row above",
  tableRowAddBelow: "Add row below",
  tableRowDelete: "Delete row",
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
