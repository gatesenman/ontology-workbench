export const desktopActions = [
  "new", "import", "save", "export", "backup", "close", "projects", "catalog",
  "terms", "advanced", "relations", "delivery", "inspector", "search", "about", "diagnostics",
  "activity",
] as const;
export type DesktopAction = (typeof desktopActions)[number];
export function isDesktopAction(value: unknown): value is DesktopAction {
  return typeof value === "string" && desktopActions.some((action) => action === value);
}
