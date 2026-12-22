# Translating the editor

The code block's language and `meta` fields, the [link editor](/reference/extensions#linkextension), the [image editor](/reference/extensions#imageextension) and the [table editor](/reference/extensions#tableextension) show English text by default. Pass your own as `texts` to the bundle:

```ts
import { GFMExtension } from "prosemirror-remark";
import { ProseMirrorUnified } from "prosemirror-unified";

const pmu = new ProseMirrorUnified([
  new GFMExtension({
    texts: {
      codeBlockLanguage: "Jazyk:",
      codeBlockLanguagePlaceholder: "žádný",
      linkOpen: "Otevřít",
      // …
    },
  }),
]);
```

`texts` is one flat object of the `Texts` type, with a key for each text. Every key is optional: one you leave out keeps its English default. Without a bundle, pass the same object to `CodeBlockExtension`, `LinkExtension`, `ImageExtension` and `TableExtension`, as `new LinkExtension({ texts })`: each reads only its own keys.

Each field has its own keys, even where the English text is the same, such as the placeholder "none" or the label "Title:", since other languages may need different words in each place.

## Fields without a visible label

A field, or a group of the table editor's buttons, is named by its visible label, which screen readers announce and voice control users say to reach it. To leave the label out, set it to `""` rather than hiding it with CSS: hidden text no longer names the field. The field's `…AriaLabel` key then becomes its accessible name instead:

```ts
new GFMExtension({
  texts: { codeBlockLanguage: "", codeBlockLanguageAriaLabel: "Jazyk" },
});
```

The `…AriaLabel` keys are used only for fields and groups without a visible label, so that the name always contains the text the user sees. The table editor's buttons are the exception: their text is short and repeats across groups ("Delete", "Left"), so their `…AriaLabel` is always their accessible name. Keep the visible text's words in it, as the English "Add row above" contains "Add" and "above".

## Keys

| Key                            | Default            | Where                                            |
| ------------------------------ | ------------------ | ------------------------------------------------ |
| `codeBlockLanguage`            | "Language:"        | The code block language field's label            |
| `codeBlockLanguageAriaLabel`   | "Language"         | Its accessible name without a label              |
| `codeBlockLanguagePlaceholder` | "none"             | Its placeholder                                  |
| `codeBlockMeta`                | "Meta:"            | The code block `meta` field's label              |
| `codeBlockMetaAriaLabel`       | "Meta"             | Its accessible name without a label              |
| `codeBlockMetaPlaceholder`     | "none"             | Its placeholder                                  |
| `linkEditor`                   | "Link"             | The link editor's name                           |
| `linkURL`                      | "URL:"             | The link editor's URL field's label              |
| `linkURLAriaLabel`             | "URL"              | Its accessible name without a label              |
| `linkURLPlaceholder`           | "none"             | Its placeholder                                  |
| `linkTitle`                    | "Title:"           | The link editor's title field's label            |
| `linkTitleAriaLabel`           | "Title"            | Its accessible name without a label              |
| `linkTitlePlaceholder`         | "none"             | Its placeholder                                  |
| `linkOpen`                     | "Open"             | The link editor's link to the URL                |
| `linkRemove`                   | "Remove"           | The link editor's button that removes the link   |
| `imageEditor`                  | "Image"            | The image editor's name                          |
| `imageLinkedTo`                | "Linked to:"       | Read out before the URL of a linked image's link |
| `imageURL`                     | "URL:"             | The image editor's URL field's label             |
| `imageURLAriaLabel`            | "URL"              | Its accessible name without a label              |
| `imageURLPlaceholder`          | "none"             | Its placeholder                                  |
| `imageAlt`                     | "Alt text:"        | The image editor's alt text field's label        |
| `imageAltAriaLabel`            | "Alt text"         | Its accessible name without a label              |
| `imageAltPlaceholder`          | "none"             | Its placeholder                                  |
| `imageTitle`                   | "Title:"           | The image editor's title field's label           |
| `imageTitleAriaLabel`          | "Title"            | Its accessible name without a label              |
| `imageTitlePlaceholder`        | "none"             | Its placeholder                                  |
| `tableEditor`                  | "Table"            | The table editor's name                          |
| `tableRow`                     | "Row:"             | The table editor's row buttons' label            |
| `tableRowAriaLabel`            | "Row"              | Its accessible name without a label              |
| `tableRowAddAbove`             | "Add above"        | The button that adds a row above                 |
| `tableRowAddAboveAriaLabel`    | "Add row above"    | Its accessible name                              |
| `tableRowAddBelow`             | "Add below"        | The button that adds a row below                 |
| `tableRowAddBelowAriaLabel`    | "Add row below"    | Its accessible name                              |
| `tableRowDelete`               | "Delete"           | The button that deletes rows                     |
| `tableRowDeleteAriaLabel`      | "Delete row"       | Its accessible name                              |
| `tableColumn`                  | "Column:"          | The table editor's column buttons' label         |
| `tableColumnAriaLabel`         | "Column"           | Its accessible name without a label              |
| `tableColumnAddLeft`           | "Add left"         | The button that adds a column on the left        |
| `tableColumnAddLeftAriaLabel`  | "Add column left"  | Its accessible name                              |
| `tableColumnAddRight`          | "Add right"        | The button that adds a column on the right       |
| `tableColumnAddRightAriaLabel` | "Add column right" | Its accessible name                              |
| `tableColumnDelete`            | "Delete"           | The button that deletes columns                  |
| `tableColumnDeleteAriaLabel`   | "Delete column"    | Its accessible name                              |
| `tableAlign`                   | "Align:"           | The table editor's alignment buttons' label      |
| `tableAlignAriaLabel`          | "Alignment"        | Its accessible name without a label              |
| `tableAlignNone`               | "None"             | The button that removes the alignment            |
| `tableAlignNoneAriaLabel`      | "Align none"       | Its accessible name                              |
| `tableAlignLeft`               | "Left"             | The button that aligns left                      |
| `tableAlignLeftAriaLabel`      | "Align left"       | Its accessible name                              |
| `tableAlignCenter`             | "Center"           | The button that centers                          |
| `tableAlignCenterAriaLabel`    | "Align center"     | Its accessible name                              |
| `tableAlignRight`              | "Right"            | The button that aligns right                     |
| `tableAlignRightAriaLabel`     | "Align right"      | Its accessible name                              |
| `tableDelete`                  | "Delete table"     | The table editor's button that deletes the table |
