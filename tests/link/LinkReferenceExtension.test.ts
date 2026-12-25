import { describe, expect, test } from "vitest";

import { LinkReferenceExtension } from "../../src/link/LinkReferenceExtension";
import { createExtensionFixture } from "../utils/fixture";
import { u } from "../utils/unist";

describe("LinkReferenceExtension", () => {
  const fx = createExtensionFixture(new LinkReferenceExtension(), []);

  test("handles the `linkReference` unist node", () => {
    expect(fx).toHandleUnistNode("linkReference");
  });

  test("provides no ProseMirror mark", () => {
    expect(fx).toProvideMark(null);
  });

  describe("converts unist -> ProseMirror", () => {
    test("a `full` reference with a definition", () => {
      expect(fx).toConvertUnistNode(
        u(
          "linkReference",
          { identifier: "linkId", referenceType: "full" },
          "Click me!",
        ),
        (b) => [b.link({ href: "https://example.test" }, "Click me!")],
        [
          {
            identifier: "linkId",
            type: "definition",
            url: "https://example.test",
          },
        ],
      );
    });

    test("a `full` reference with a titled definition", () => {
      expect(fx).toConvertUnistNode(
        u(
          "linkReference",
          { identifier: "linkId", referenceType: "full" },
          "Click me!",
        ),
        (b) => [
          b.link(
            {
              href: "https://example.test",
              title: "This link has a title",
            },
            "Click me!",
          ),
        ],
        [
          {
            identifier: "linkId",
            title: "This link has a title",
            type: "definition",
            url: "https://example.test",
          },
        ],
      );
    });

    test("a `full` reference without a definition", () => {
      expect(fx).toConvertUnistNode(
        u(
          "linkReference",
          { identifier: "linkId", referenceType: "full" },
          "Click me!",
        ),
        (b) => [
          b.link(
            {
              href: null,
            },
            "Click me!",
          ),
        ],
      );
    });

    // A reference whose definition is missing, while other definitions do exist,
    // Must be left with no href rather than picking up an unrelated definition.
    test("a `full` reference with only an unrelated definition", () => {
      expect(fx).toConvertUnistNode(
        u(
          "linkReference",
          { identifier: "linkId", referenceType: "full" },
          "Click me!",
        ),
        (b) => [
          b.link(
            {
              href: null,
            },
            "Click me!",
          ),
        ],
        [
          {
            identifier: "otherId",
            type: "definition",
            url: "https://example.test",
          },
        ],
      );
    });

    test("a `full` reference with duplicate definitions", () => {
      expect(fx).toConvertUnistNode(
        u(
          "linkReference",
          { identifier: "linkId", referenceType: "full" },
          "Click me!",
        ),
        (b) => [
          b.link(
            { href: "https://first.test", title: "First title" },
            "Click me!",
          ),
        ],
        [
          {
            identifier: "linkId",
            title: "First title",
            type: "definition",
            url: "https://first.test",
          },
          {
            identifier: "linkId",
            title: "Second title",
            type: "definition",
            url: "https://second.test",
          },
        ],
      );
    });

    test("several references sharing an identifier", () => {
      expect(fx).toConvertUnistNode(
        u(
          "paragraph",
          u(
            "linkReference",
            { identifier: "linkId", referenceType: "full" },
            "a",
          ),
          " and ",
          u(
            "linkReference",
            { identifier: "linkId", referenceType: "full" },
            "b",
          ),
        ),
        (b) => [
          b.p(
            b.link({ href: "https://example.test" }, "a"),
            " and ",
            b.link({ href: "https://example.test" }, "b"),
          ),
        ],
        [
          {
            identifier: "linkId",
            type: "definition",
            url: "https://example.test",
          },
        ],
      );
    });

    test.each(["constructor", "__proto__"])(
      "a reference with the identifier `%s`",
      (identifier) => {
        expect(fx).toConvertUnistNode(
          u(
            "linkReference",
            { identifier, referenceType: "full" },
            "Click me!",
          ),
          (b) => [b.link({ href: "https://example.test" }, "Click me!")],
          [{ identifier, type: "definition", url: "https://example.test" }],
        );
      },
    );

    test.each(["constructor", "__proto__"])(
      "a reference with the identifier `%s` and only an unrelated definition",
      (identifier) => {
        expect(fx).toConvertUnistNode(
          u(
            "linkReference",
            { identifier, referenceType: "full" },
            "Click me!",
          ),
          (b) => [b.link({ href: null }, "Click me!")],
          [
            {
              identifier: "otherId",
              type: "definition",
              url: "https://example.test",
            },
          ],
        );
      },
    );

    test("adjacent references with different identifiers", () => {
      expect(fx).toConvertUnistNode(
        u(
          "paragraph",
          u(
            "linkReference",
            { identifier: "firstId", referenceType: "full" },
            "a",
          ),
          u(
            "linkReference",
            { identifier: "secondId", referenceType: "full" },
            "b",
          ),
        ),
        (b) => [
          b.p(
            b.link({ href: "https://first.test" }, "a"),
            b.link({ href: "https://second.test" }, "b"),
          ),
        ],
        [
          {
            identifier: "firstId",
            type: "definition",
            url: "https://first.test",
          },
          {
            identifier: "secondId",
            type: "definition",
            url: "https://second.test",
          },
        ],
      );
    });
  });
});
