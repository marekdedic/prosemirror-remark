# Markdown output and limitations

`parse` and `serialize` aren't exact inverses. The editor keeps what the Markdown means, not how it was written, so `serialize` writes everything in one consistent style. Round-tripping a document through the editor can change its formatting, but not what it renders to, apart from the [limitations](#limitations) below.

## Output style

| Construct                   | Input (any of)                              | Output                         |
| --------------------------- | ------------------------------------------- | ------------------------------ |
| Bold                        | `**bold**`, `__bold__`                      | `**bold**`                     |
| Italic                      | `*italic*`, `_italic_`                      | `*italic*`                     |
| Bold italic                 | `***text***`, `**_text_**`, …               | `***text***`                   |
| Strikethrough (GFM)         | `~text~`, `~~text~~`                        | `~~text~~`                     |
| Heading                     | `## Heading`, `Heading` underlined with `---` | `## Heading`                 |
| Bullet list                 | `- item`, `* item`, `+ item`                | `* item`                       |
| Ordered list                | `1. item`, `1) item`                        | `1. item`                      |
| Code block                  | fenced with ```` ``` ```` or `~~~`, indented | fenced with ```` ``` ````     |
| Horizontal rule             | `---`, `***`, `___`                         | `---`                          |
| Hard line break             | two trailing spaces, trailing `\`           | trailing `\`                   |
| Link whose text is its URL  | `<https://example.com>`, `[https://example.com](https://example.com)` | `<https://example.com>` |
| Extended autolink (GFM)     | `www.example.com`                           | `[www.example.com](http://www.example.com)` |
| Table (GFM)                 | `a \| b` over `- \| -`, with or without outer pipes | `\| a \| b \|` over `\| - \| - \|`, with the columns lined up |
| Reference link              | `[text][id]` with `[id]: https://example.com` | `[text](https://example.com)` |
| Reference image             | `![alt][id]` with `[id]: image.png`         | `![alt](image.png)`            |

A level 1 or 2 heading with text that contains a hard line break is underlined instead, as `Heading` underlined with `===` or `---`, because a `#` heading can't span lines. A hard line break at the end of a heading is left out.

A loose list is written with a blank line between all its items and between all the blocks in its items, even if the original only had some of them. Both render the same.

Reference-style links and images are resolved when parsing, so they come back out as inline links and images, and the definitions are dropped. A reference without a matching definition isn't a link in Markdown, so it stays plain text.

## Spec conformance

The test suite checks every example from the [CommonMark spec](https://spec.commonmark.org/) and every GFM extension example from the [GFM spec](https://github.github.com/gfm/), with [`HTMLExtension`](/reference/extensions#htmlextension) added: it parses the example, serializes it, and checks that the result renders to the same HTML as the original. All examples pass except the ones affected by the limitations below. The examples that don't pass are listed with their cause in [`tests/CommonMarkSpec.test.ts`](https://github.com/marekdedic/prosemirror-remark/blob/master/tests/CommonMarkSpec.test.ts) and [`tests/GFMSpec.test.ts`](https://github.com/marekdedic/prosemirror-remark/blob/master/tests/GFMSpec.test.ts).

## Limitations

When parsing drops something, it logs a warning to the console.

- **Raw HTML** is dropped when parsing, both HTML blocks and inline HTML such as `<br>`, unless you add [`HTMLExtension`](/reference/extensions#htmlextension).
- **Inline HTML at the start of a line** comes back as an HTML block if an edit leaves it there, for example by deleting the text before `<!-- comment -->` or `<div>`. Markdown has no way to write such a line as inline HTML, because a line starting with a block-level tag, a comment or a tag alone on the line starts an HTML block. The HTML block then also holds the rest of the paragraph, as raw HTML.
- **A hard line break right before inline HTML** that could start an HTML block, such as `<div>` or `<!-- comment -->`, becomes a space when serializing, for the same reason.
- **An HTML block that isn't closed**, such as `<!-- note` without `-->` or `<pre>` without `</pre>`, runs to the end of the document or of the block quote or list item it's in. Anything added after it in the editor becomes part of the HTML when the Markdown is parsed again.
- **Empty paragraphs in a list item** are left out, because Markdown can't write them: an item can start with at most one blank line, and elsewhere the extra blank lines would make the list loose. An item starting with them starts with the block after them. A task item keeps its first paragraph, which is written after the checkbox.
- **Hard line breaks in level 3–6 headings** become a space when serializing, and so do line breaks in their inline HTML and inline code. Only level 1 and 2 headings have an underlined form, which can span lines. The same goes for a level 1 or 2 heading without text, or one starting with inline HTML, which could be read as an HTML block when underlined.
- **Links without any text**, such as `[](https://example.com)`, are dropped when parsing, because a ProseMirror mark needs content to attach to. As they're invisible in the editor anyway, this is an accepted limitation.
- **Emphasis nested inside emphasis of the same type**, such as `*(*foo*)*` or `__foo __bar__ baz__`, collapses into a single level when parsing, because a ProseMirror text node can carry each mark only once. As the nested and collapsed forms render identically, this is an accepted limitation.
- **Empty paragraphs at the start and end of the document** are left out, because Markdown can't write them.
- **Table cells past the header's width** are dropped when parsing, because GFM doesn't render them. Short rows are filled up with empty cells.
- **Inline code in a table cell** with an odd number of backslashes right before a `|` is written as plain text, because GFM has no way to write it. In inline HTML in a cell, `|` is written as `&#124;`. Line endings in a cell become spaces.
- The GFM spec autolinks `ftp://` addresses, but github.com and micromark don't, so neither does this package.
