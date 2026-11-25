import { createRuntime } from "../core/bootstrap.js";

// Preview serving and acceptance seeding must use the same existing store layout.
// Desktop deliberately keeps its separate userData/projects directory.
export function createPreviewRuntime(
  root: string,
  options: Omit<Parameters<typeof createRuntime>[1], "projectDirectory">,
) {
  return createRuntime(root, { ...options, projectDirectory: root });
}
