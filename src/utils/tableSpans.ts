import type { AttributeSpec } from "prosemirror-model";

const single: AttributeSpec = {
  default: 1,
  validate: (value: unknown): void => {
    if (value !== 1) {
      throw new RangeError("Markdown tables can't have merged cells");
    }
  },
};

// Prosemirror-tables needs the attributes
export const spanAttrs: Record<string, AttributeSpec> = {
  colspan: single,
  rowspan: single,
};
