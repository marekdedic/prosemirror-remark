const openableProtocols = ["http:", "https:", "mailto:"];

// The URL a popover's "Open" links to: only for schemes that can't run code in
// the page
export function openableHref(
  href: string | null | undefined,
  base: string,
): string | null {
  if (href === null || href === undefined || href === "") {
    return null;
  }
  try {
    const url = new URL(href, base);
    return openableProtocols.includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
