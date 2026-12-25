import type { LinkReference } from "mdast";
import type { Mark, Node as ProseMirrorNode, Schema } from "prosemirror-model";

import { type Extension, MarkExtension } from "prosemirror-unified";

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
    // Until resolved, the identifier stands in for the title, so that adjacent
    // references to different definitions don't merge into a single link.
    const mark = proseMirrorSchema.marks["link"].create({
      href: null,
      title: node.identifier,
    });
    // Identifiers come from the document, so they can be e.g. `constructor`.
    context.LinkReferenceExtension ??= {
      marks: Object.create(null) as LinkReferenceExtensionContext["marks"],
    };
    (context.LinkReferenceExtension.marks[node.identifier] ??= []).push(mark);
    return addMarkToNodes(convertedChildren, mark);
  }
}
