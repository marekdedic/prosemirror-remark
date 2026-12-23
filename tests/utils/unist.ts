import type { UnistLike } from "./fixture";

type Child = UnistLike | string;

export function u(
  type: string,
  attrsOrFirstChild?: Child | Record<string, unknown>,
  ...rest: Array<Child>
): UnistLike {
  const hasAttrs =
    typeof attrsOrFirstChild === "object" && !("type" in attrsOrFirstChild);
  const children =
    attrsOrFirstChild === undefined || hasAttrs
      ? rest
      : [attrsOrFirstChild as Child, ...rest];
  return {
    ...(hasAttrs && attrsOrFirstChild),
    children: children.map((child) =>
      typeof child === "string" ? { type: "text", value: child } : child,
    ),
    type,
  };
}
