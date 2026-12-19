// The pasted text, read as ProseMirror reads it
export function clipboardText(data: DataTransfer): string {
  for (const format of ["text/plain", "Text"]) {
    const text = data.getData(format);
    if (text !== "") {
      return text;
    }
  }
  return data.getData("text/uri-list").replace(/\r?\n/gu, " ");
}
