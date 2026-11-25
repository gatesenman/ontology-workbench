/** Ignore only boundary whitespace and line-ending differences, never infer semantic equivalence. */
export function hasDefinitionChange(before: string, after: string): boolean {
  const normalized = (value: string) => value.replace(/\r\n?/g, '\n').trim();
  return normalized(before) !== normalized(after);
}
