import { tests } from "commonmark-spec";
import { micromark } from "micromark";
import { ProseMirrorUnified } from "prosemirror-unified";

import { HTMLExtension } from "../src/HTMLExtension";
import { MarkdownExtension } from "../src/MarkdownExtension";
import { type KnownFailure, testSpecExamples } from "./utils/spec";

const knownFailures: Array<KnownFailure> = [
  {
    cause: "nested emphasis of the same type collapses (accepted limitation)",
    examples: [
      369, 373, 389, 407, 408, 409, 417, 418, 419, 425, 426, 427, 432, 461, 463,
      464, 465, 466, 468,
    ],
  },
  {
    cause: "empty link is dropped (accepted limitation)",
    examples: [484, 487],
  },
];

const pmu = new ProseMirrorUnified([
  new MarkdownExtension(),
  new HTMLExtension(),
]);

const render = (markdown: string): string =>
  micromark(markdown, {
    allowDangerousHtml: true,
    allowDangerousProtocol: true,
  });

testSpecExamples(pmu, render, tests, knownFailures);
