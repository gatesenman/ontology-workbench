export const workbenchViews = [
  "projects",
  "catalog",
  "terms",
  "advanced",
  "relations",
  "delivery",
  "ai",
  "diagnostics",
] as const;
export type WorkbenchView = (typeof workbenchViews)[number];
export function parseWorkbenchAddress(hash: string): {
  projectId: string | null;
  view: WorkbenchView;
} {
  const params = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  const requested = params.get("view");
  const projectId = params.get("project");
  const view = workbenchViews.includes(requested as WorkbenchView)
    ? (requested as WorkbenchView)
    : projectId
      ? "terms"
      : "projects";
  return { projectId, view };
}
export function workbenchHash(projectId: string | null, view: WorkbenchView): string {
  const params = new URLSearchParams();
  if (projectId && view !== "projects") params.set("project", projectId);
  params.set("view", view === "projects" && !projectId ? "projects" : view);
  return `#${params}`;
}
