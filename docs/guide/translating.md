# Translating the editor

The fields of code blocks and the [link, image and table editors](/reference/extensions#popover-editors) show English text by default. Pass your own as `texts` to the bundle:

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

Any key you leave out keeps its English default. For TypeScript, the type of the whole object is exported as `Texts`.

Without a bundle, pass the same object to each of `CodeBlockExtension`, `LinkExtension`, `ImageExtension` and `TableExtension`, as in `new LinkExtension({ texts })`.

## Accessible names

Many keys have a counterpart ending in `AriaLabel`, such as `codeBlockLanguageAriaLabel` for `codeBlockLanguage`, with a name for screen readers and voice control. Translate these too, or the editor won't be accessible in your language:

- **For buttons in the table editor**, the `…AriaLabel` is always used. The visible text is short and repeats ("Delete"), so the accessible name says the whole of it ("Delete row"). Keep the words of the visible text in it, so that voice control users can say what they see.
- **For labels of fields and button groups**, the visible label is also the accessible name. The `…AriaLabel` replaces it if you leave the visible label out.

To leave a visible label out, set it to `""` rather than hiding it with CSS, which would leave the field without a name:

```ts
new GFMExtension({
  texts: { codeBlockLanguage: "", codeBlockLanguageAriaLabel: "Jazyk" },
});
```

## Keys

The third column is the default of the key with `AriaLabel` added, where there is one.

### Code block fields

| Key                            | Default     | `…AriaLabel` default | Where                       |
| ------------------------------ | ----------- | -------------------- | --------------------------- |
| `codeBlockLanguage`            | "Language:" | "Language"           | Label of the language field |
| `codeBlockLanguagePlaceholder` | "none"      | –                    | Its placeholder             |
| `codeBlockMeta`                | "Meta:"     | "Meta"               | Label of the `meta` field   |
| `codeBlockMetaPlaceholder`     | "none"      | –                    | Its placeholder             |

### Link editor

| Key                    | Default                           | `…AriaLabel` default | Where                                                               |
| ---------------------- | --------------------------------- | -------------------- | ------------------------------------------------------------------- |
| `linkEditor`           | "Link"                            | –                    | Name of the link editor                                             |
| `linkURL`              | "URL:"                            | "URL"                | Label of the URL field                                              |
| `linkURLPlaceholder`   | "none"                            | –                    | Its placeholder                                                     |
| `linkTitle`            | "Title:"                          | "Title"              | Label of the title field                                            |
| `linkTitlePlaceholder` | "none"                            | –                    | Its placeholder                                                     |
| `linkOpen`             | "Open"                            | –                    | Link that opens the URL                                             |
| `linkRemove`           | "Remove"                          | –                    | Button that removes the link                                        |
| `linkRemoveDisabled`   | "Markdown always links this text" | –                    | Tooltip of the remove button on a URL that Markdown links by itself |

### Image editor

| Key                     | Default      | `…AriaLabel` default | Where                                                             |
| ----------------------- | ------------ | -------------------- | ----------------------------------------------------------------- |
| `imageEditor`           | "Image"      | –                    | Name of the image editor                                          |
| `imageURL`              | "URL:"       | "URL"                | Label of the URL field                                            |
| `imageURLPlaceholder`   | "none"       | –                    | Its placeholder                                                   |
| `imageAlt`              | "Alt text:"  | "Alt text"           | Label of the alt text field                                       |
| `imageAltPlaceholder`   | "none"       | –                    | Its placeholder                                                   |
| `imageTitle`            | "Title:"     | "Title"              | Label of the title field                                          |
| `imageTitlePlaceholder` | "none"       | –                    | Its placeholder                                                   |
| `imageLinkedTo`         | "Linked to:" | –                    | Read out by screen readers before the URL a linked image links to |

### Table editor

| Key                   | Default        | `…AriaLabel` default | Where                             |
| --------------------- | -------------- | -------------------- | --------------------------------- |
| `tableEditor`         | "Table"        | –                    | Name of the table editor          |
| `tableRow`            | "Row:"         | "Row"                | Label of the row buttons          |
| `tableRowAddAbove`    | "Add above"    | "Add row above"      | Button                            |
| `tableRowAddBelow`    | "Add below"    | "Add row below"      | Button                            |
| `tableRowDelete`      | "Delete"       | "Delete row"         | Button                            |
| `tableColumn`         | "Column:"      | "Column"             | Label of the column buttons       |
| `tableColumnAddLeft`  | "Add left"     | "Add column left"    | Button                            |
| `tableColumnAddRight` | "Add right"    | "Add column right"   | Button                            |
| `tableColumnDelete`   | "Delete"       | "Delete column"      | Button                            |
| `tableAlign`          | "Align:"       | "Alignment"          | Label of the alignment buttons    |
| `tableAlignNone`      | "None"         | "Align none"         | Button that removes the alignment |
| `tableAlignLeft`      | "Left"         | "Align left"         | Button                            |
| `tableAlignCenter`    | "Center"       | "Align center"       | Button                            |
| `tableAlignRight`     | "Right"        | "Align right"        | Button                            |
| `tableDelete`         | "Delete table" | –                    | Button that deletes the table     |
