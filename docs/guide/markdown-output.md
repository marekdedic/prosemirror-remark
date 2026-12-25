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

Reference-style links and images are resolved when parsing, so they come back out as inline links and images, and the definitions are dropped. A reference without a matching definition isn't a link in Markdown, so it stays plain text.

Blank lines in a loose list are evened out: if some of its items are separated by a blank line, all of them will be.

## Changes on load

An editable editor may change a document right after loading it: a list becomes [loose](/reference/extensions#lists) if Markdown can't write its content as a tight one, and a table at the start or end of the document gets an empty paragraph next to it.

If your app tracks unsaved changes, don't count these. Their transaction goes through `dispatchTransaction` like any other, but has the `addToHistory` metadata set to `false`:

```ts
if (tr.docChanged && tr.getMeta("addToHistory") !== false) {
  markAsUnsaved();
}
```

## Limitations

### Lost when parsing

When parsing drops something, it logs a warning to the console.

- **Raw HTML**, both HTML blocks and inline HTML such as `<br>`, unless you add [`HTMLExtension`](/reference/extensions#htmlextension).
- **Links without any text**, such as `[](https://example.com)`. They're invisible when rendered.
- **Table cells past the header's width.** GFM doesn't render them either.
- **Emphasis nested inside emphasis of the same type**, such as `*(*foo*)*`, collapses into a single level, which renders the same.

`ftp://` addresses aren't turned into links, unlike in the GFM spec. GitHub doesn't do so either.

### Lost when serializing

Markdown has no way to write some of what the editor can hold:

- **Empty paragraphs** at the start and end of the document and in list items are left out.
- **URLs and email addresses that aren't links**, such as one that was just typed or had its automatic link undone, become links with `ExtendedAutolinkExtension`. GitHub also links them in Markdown files, even when they're escaped.
- **Hard line breaks in headings** become a space in level 3–6 headings. A level 1 or 2 heading with a line break is written underlined with `===` or `---` instead of with `#`, which allows it to span lines.
- **Inline code in a table cell** with a backslash right before a `|` may be written as plain text.
- **The `meta` of a code block without a language** is left out.
- **A [loose list](/reference/extensions#lists) with a single item** containing a single block becomes tight.

### With `HTMLExtension`

Markdown reads a line starting with a tag such as `<div>`, or with a comment, as the start of an HTML block. Edits around raw HTML can therefore change what it is when the Markdown is parsed again:

- Inline HTML that ends up at the start of a line becomes an HTML block, together with the rest of its paragraph.
- A hard line break right before such inline HTML becomes a space.
- An HTML block that isn't closed, such as `<!-- note` without `-->`, swallows anything added after it.

## Spec conformance

The test suite round-trips every example from the [CommonMark spec](https://spec.commonmark.org/) and every GFM extension example from the [GFM spec](https://github.github.com/gfm/), with `HTMLExtension` added, and checks that the result renders to the same HTML. The few that don't are caused by the limitations above, and are listed in [`tests/CommonMarkSpec.test.ts`](https://github.com/marekdedic/prosemirror-remark/blob/master/tests/CommonMarkSpec.test.ts) and [`tests/GFMSpec.test.ts`](https://github.com/marekdedic/prosemirror-remark/blob/master/tests/GFMSpec.test.ts).
