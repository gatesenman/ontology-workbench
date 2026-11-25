import { z } from "zod";
export const healthSchema = z.object({
  status: z.enum(["ready", "degraded", "blocked"]),
  checkedAt: z.string(),
  version: z.string(),
  platform: z.string(),
  arch: z.string(),
  electron: z.string(),
  bundledNode: z.string(),
  firstRun: z.boolean(),
  upgradeFrom: z.string().nullable(),
  storageFormat: z.literal(1),
  checks: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      state: z.enum(["pass", "warning", "fail"]),
      message: z.string(),
    }),
  ),
  networkPolicy: z.literal("explicit_model_consent_only"),
});
export type ApplicationHealthReport = z.infer<typeof healthSchema>;
export const healthCommands = [
  z.object({ kind: z.literal("app.health") }).strict(),
  z.object({ kind: z.literal("app.health.refresh") }).strict(),
] as const;
