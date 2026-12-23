import type { Processor } from "unified";
import type { Node as UnistNode } from "unist";

export type UnifiedProcessor = Processor<
  UnistNode,
  UnistNode,
  UnistNode,
  UnistNode,
  string
>;
