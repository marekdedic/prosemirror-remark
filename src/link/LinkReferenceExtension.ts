import type { Definition, LinkReference, Nodes } from "mdast";
import type { Mark, Node as ProseMirrorNode, Schema } from "prosemirror-model";
import type { Node as UnistNode } from "unist";

import { type Extension, MarkExtension } from "prosemirror-unified";

import type { UnifiedProcessor } from "../utils/UnifiedProcessor";

import {
  DefinitionExtension,
  type DefinitionExtensionContext,
} from "../extensions/DefinitionExtension";
import { addMarkToNodes } from "../utils/addMarkToNodes";
import { resolveReferences } from "../utils/resolveReferences";
import { LinkExtension } from "./LinkExtension";

export interface LinkReferenceExtensionContext {
  marks: Record<string, Array<Mark>>;
}

// ProseMirror joins adjacent text when building its parent. The link marks
// need their final URL and title by then, even for definitions further down.
const definitionsByReference = new WeakMap<
  LinkReference,
  Map<string, Definition>
>();

export class LinkReferenceExtension extends MarkExtension<LinkReference> {
  public override dependencies(): Array<Extension> {
    return [new DefinitionExtension(), new LinkExtension()];
  }

  public override postUnistToProseMirrorHook(
    context: Partial<{
      DefinitionExtension: DefinitionExtensionContext;
      LinkReferenceExtension: LinkReferenceExtensionContext;
    }>,
  ): void {
    if (context.LinkReferenceExtension === undefined) {
      return;
    }
    for (const marks of Object.values(context.LinkReferenceExtension.marks)) {
      for (const mark of marks) {
        (mark.attrs as Record<string, unknown>)["title"] = null;
      }
    }
    if (context.DefinitionExtension === undefined) {
      return;
    }
    resolveReferences(
      context.LinkReferenceExtension.marks,
      context.DefinitionExtension.definitions,
      "href",
    );
  }

  public override processConvertedUnistNodes(): never {
    throw new Error(
      "LinkReferenceExtension has no ProseMirror mark, so it never converts ProseMirror nodes to unist nodes.",
    );
  }

  public override proseMirrorMarkName(): null {
    return null;
  }

  public override proseMirrorMarkSpec(): null {
    return null;
  }

  public override unifiedInitializationHook(
    processor: UnifiedProcessor,
  ): UnifiedProcessor {
    return processor.use(indexDefinitions);
  }

  public override unistNodeName(): "linkReference" {
    return "linkReference";
  }

  public override unistNodeToProseMirrorNodes(
    node: LinkReference,
    proseMirrorSchema: Schema<string, string>,
    convertedChildren: Array<ProseMirrorNode>,
    context: Partial<{
      LinkReferenceExtension: LinkReferenceExtensionContext;
    }>,
  ): Array<ProseMirrorNode> {
    const definition = definitionsByReference.get(node)?.get(node.identifier);
    // For unist nodes supplied directly, keep the identifier until resolution.
    const mark = proseMirrorSchema.marks["link"].create({
      href: definition?.url ?? null,
      title: definition === undefined ? node.identifier : definition.title,
    });
    if (definition !== undefined) {
      return addMarkToNodes(convertedChildren, mark);
    }
    // Identifiers come from the document, so they can be e.g. `constructor`.
    context.LinkReferenceExtension ??= {
      marks: Object.create(null) as LinkReferenceExtensionContext["marks"],
    };
    (context.LinkReferenceExtension.marks[node.identifier] ??= []).push(mark);
    return addMarkToNodes(convertedChildren, mark);
  }
}

function indexDefinitions(): (tree: UnistNode) => void {
  return (tree) => {
    const definitions = new Map<string, Definition>();
    function visit(node: Nodes): void {
      if (node.type === "definition") {
        if (!definitions.has(node.identifier)) {
          definitions.set(node.identifier, node);
        }
      } else if (node.type === "linkReference") {
        definitionsByReference.set(node, definitions);
      } else if ("children" in node) {
        node.children.forEach(visit);
      }
    }
    visit(tree as Nodes);
  };
}
