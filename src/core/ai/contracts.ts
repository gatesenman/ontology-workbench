import { z } from "zod";
import { localStateSchema } from "./local-contracts.js";

export const modelConfigSchema = z
  .object({
    baseUrl: z.string().trim().max(2048),
    model: z
      .string()
      .trim()
      .max(200)
      .regex(/^[a-zA-Z0-9_.:/-]*$/),
    timeoutSeconds: z.number().int().min(5).max(120),
    allowLoopbackHttp: z.boolean(),
    storage: z.enum(["session", "system"]),
  })
  .strict();
export type ModelConfig = z.infer<typeof modelConfigSchema>;
export const configStatusSchema = z.object({
  mode:z.enum(["local","online"]).default("online"),
  local:localStateSchema.optional(),
  config: modelConfigSchema.extend({ model: z.string().max(200) }),
  hasKey: z.boolean(),
  ready: z.boolean(),
  systemStorageAvailable: z.boolean(),
  keyState: z.enum(["unconfigured", "session", "system", "locked"]),
});
export type ConfigStatus = z.infer<typeof configStatusSchema>;
export const planSchema = z.object({
  mode:z.enum(["local","online"]).default("online"),
  readiness: z.enum(["offline", "sendable"]),
  blockingReasons: z.array(z.string()),
  id: z.uuid(),
  expiresAt: z.string(),
  endpoint: z.string(),
  model: z.string(),
  tableCount: z.number(),
  columnCount: z.number(),
  requestBytes: z.number(),
  requests: z.array(z.object({ tableId: z.string(), body: z.string() })),
  payloadSha256: z.string(),
  sourceRevision: z.number(),
});
export type GenerationPlan = z.infer<typeof planSchema>;
const jobBase = z.object({
  id: z.uuid(),
  sourceProjectId: z.uuid(),
  sourceRevision: z.number(),
  createdAt: z.string(),
  endpoint: z.string(),
  model: z.string(),
  tableTotal: z.number(),
  completedTables: z.number(),
  payloadSha256: z.string(),
});
export const jobSchema = z.discriminatedUnion("status", [
  jobBase.extend({ status: z.literal("queued") }),
  jobBase.extend({
    status: z.literal("running"),
    stage: z.enum(["requesting", "validating", "saving"]),
  }),
  jobBase.extend({ status: z.literal("cancelling") }),
  jobBase.extend({ status: z.literal("cancelled"), finishedAt: z.string() }),
  jobBase.extend({ status: z.literal("interrupted"), finishedAt: z.string() }),
  jobBase.extend({
    status: z.literal("failed"),
    finishedAt: z.string(),
    errorCode: z.string(),
    message: z.string(),
  }),
  jobBase.extend({
    status: z.literal("succeeded"),
    finishedAt: z.string(),
    resultProjectId: z.uuid(),
  }),
]);
export type GenerationJob = z.infer<typeof jobSchema>;
export const aiCommands = [
 z.object({kind:z.literal("ai.mode.set"),mode:z.enum(["local","online"])}).strict(),
 z.object({kind:z.literal("ai.local.control"),action:z.enum(["check","stop"])}).strict(),
  z.object({ kind: z.literal("ai.config.get") }).strict(),
  z
    .object({
      kind: z.literal("ai.config.set"),
      config: modelConfigSchema,
      apiKey: z
        .string()
        .max(4096)
        .regex(/^[^\x00-\x20\x7f]*$/)
        .optional(),
      clearKey: z.boolean().default(false),
    })
    .strict(),
  z
    .object({
      kind: z.literal("ai.plan"),
      projectId: z.uuid(),
      revision: z.number().int().nonnegative(),
      tableIds: z.array(z.string().min(1).max(512)).min(1).max(10),
      instructions: z.string().max(2000),
    })
    .strict(),
  z
    .object({
      kind: z.literal("ai.start"),
      planId: z.uuid(),
      consent: z.literal(true),
    })
    .strict(),
  z.object({ kind: z.literal("ai.job.get"), id: z.uuid() }).strict(),
  z.object({ kind: z.literal("ai.jobs") }).strict(),
  z.object({ kind: z.literal("ai.cancel"), id: z.uuid() }).strict(),
] as const;
export type AiCommand = z.infer<(typeof aiCommands)[number]>;
export const aiReplies = [
  z.object({ kind: z.literal("ai.config"), status: configStatusSchema }),
  z.object({ kind: z.literal("ai.plan"), plan: planSchema }),
  z.object({ kind: z.literal("ai.job"), job: jobSchema }),
  z.object({ kind: z.literal("ai.jobs"), jobs: z.array(jobSchema) }),
] as const;
export type AiReply = z.infer<(typeof aiReplies)[number]>;
