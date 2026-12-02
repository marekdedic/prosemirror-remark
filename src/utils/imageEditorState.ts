import type { Node as ProseMirrorNode } from "prosemirror-model";

import { type EditorState, PluginKey } from "prosemirror-state";

export interface ImageEditorState {
  // The image whose src isn't loaded while its URL is being typed
  deferred: TrackedImage | null;
  // The image node at deferred, which its view compares itself to, as a node
  // view's position isn't reliable while it's updated
  deferredNode: ProseMirrorNode | null;
  // Changes when the popover starts deferring an image, so that a new version
  // of the deferred image can be told apart from another image
  hold: number;
  inserted: TrackedImage | null;
  // The src the deferred image showed before its URL was typed, for a view of
  // it that's built meanwhile. Null for an image the popover inserted.
  loadedSrc: string | null;
}

// An image's position, kept while the image is deleted, as by an undo, so
// that a redo, which inserts it where it was, finds it again
export interface TrackedImage {
  pos: number;
  // Whether the image is in the document
  present: boolean;
}

export const imageEditorKey = new PluginKey<ImageEditorState>(
  "prosemirrorRemarkImageEditor",
);

// The src a deferred image shows, or undefined for an image that isn't
// deferred
export function deferredSrc(
  state: EditorState,
  node: ProseMirrorNode,
): string | null | undefined {
  const value = imageEditorKey.getState(state);
  return value?.deferredNode === node ? value.loadedSrc : undefined;
}

export function hasImageEditor(state: EditorState): boolean {
  return imageEditorKey.get(state) !== undefined;
}
