import type { EditorView } from "prosemirror-view";

import {
  normaliseHref,
  normaliseTitle,
  stripTypedHref,
} from "../link/linkTransaction";
import { lineEnding, lineEndingGlobal } from "../utils/lineEnding";
import { ControlField } from "./ControlField";

interface PopoverFieldOptions<T> {
  ariaLabel: string;
  className: string;
  // Called with the normalised value, see ControlField
  commit(value: T): boolean;
  current(): T;
  label: string;
  onKeyDown(event: KeyboardEvent): void;
  placeholder: string;
}

// A field for text such as a title, null when it's empty. An input can't show
// line endings, so they're shown as spaces, and kept until the field is edited.
export function textField(
  view: EditorView,
  options: PopoverFieldOptions<string | null>,
): ControlField {
  return new ControlField(view, {
    ...options,
    attributes: {
      autocomplete: "off",
      dir: "auto",
      placeholder: options.placeholder,
    },
    autosize: false,
    commit: (value): boolean => options.commit(normaliseTitle(value)),
    current: (): string =>
      options.current()?.replace(lineEndingGlobal, " ") ?? "",
    filterInsertion: (data): string | null =>
      lineEnding.test(data) ? data.replace(lineEndingGlobal, " ") : null,
    strip: (value): string => value,
  });
}

export function urlField(
  view: EditorView,
  options: PopoverFieldOptions<string>,
): ControlField {
  return new ControlField(view, {
    ...options,
    attributes: {
      autocomplete: "off",
      dir: "ltr",
      inputmode: "url",
      placeholder: options.placeholder,
      spellcheck: "false",
    },
    autosize: false,
    commit: (value): boolean => options.commit(normaliseHref(value)),
    current: (): string => options.current(),
    // Pasted text is trimmed whole, typed spaces are kept, as in a URL with
    // spaces, and trimmed when committed
    filterInsertion: (data, inputType): string | null =>
      lineEnding.test(data) ||
      (inputType === "insertFromPaste" && data !== data.trim())
        ? normaliseHref(data)
        : null,
    shows: (value): boolean => normaliseHref(value) === options.current(),
    strip: stripTypedHref,
  });
}
