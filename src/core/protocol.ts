import {assistCommands,assistReplies} from "./assistance/contracts.js";
import type {AssistReply} from "./assistance/contracts.js";
import { z } from "zod";
import {mappingCommands,mappingPreviewSchema} from "./mapping/contracts.js";
import { healthCommands, healthSchema } from "./health-contracts.js";
import type { ApplicationHealthReport } from "./health-contracts.js";
import { aiCommands, aiReplies } from "./ai/contracts.js";
import type { AiReply } from "./ai/contracts.js";
import { MAX_FILE_BYTES, projectSchema } from "./model.js";
import type { Project, ProjectSummary } from "./model.js";
import type { ActivityEntry, TermDraft, WorkspacePrefs } from "./workspace-state.js";
const projectId = z.uuid();
export const commandSchema = z.discriminatedUnion("kind", [
  ...aiCommands,
  ...assistCommands,
  ...mappingCommands,
  ...healthCommands,
  z.object({ kind: z.literal("list") }).strict(),
  z.object({ kind: z.literal("open"), id: projectId }).strict(),
  z
    .object({
      kind: z.literal("create"),
      name: z.string().trim().min(1).max(80),
    })
    .strict(),
  z.object({ kind: z.literal("demo") }).strict(),
  z
    .object({
      kind: z.literal("import"),
      name: z.string().trim().min(1).max(80),
      filename: z.string().min(1).max(256),
      content: z.string().max(Math.ceil((MAX_FILE_BYTES * 4) / 3) + 4),
    })
    .strict(),
  z
    .object({
      kind: z.literal("edit"),
      id: projectId,
      revision: z.number().int().nonnegative(),
      termId: z.string().min(1).max(512),
      name: z.string().trim().min(1).max(512),
      description: z.string().max(20_000),
      attributes: z
        .array(
          z
            .object({
              id: z.string().min(1).max(512),
              name: z.string().trim().min(1).max(512),
              description: z.string().max(20_000),
            })
            .strict(),
        )
        .max(20_000),
      reviewed: z.boolean(),
    })
    .strict(),
  z.object({ kind: z.literal("export"), id: projectId }).strict(),
  z.object({ kind: z.literal("recover"), id: projectId }).strict(),
  z.object({ kind: z.literal("prefs.get") }).strict(),
  z.object({ kind: z.literal("prefs.set"), guideDismissed: z.boolean() }).strict(),
  z.object({ kind: z.literal("draft.get"), projectId }).strict(),
  z
    .object({
      kind: z.literal("draft.save"),
      projectId,
      projectRevision: z.number().int().nonnegative(),
      termId: z.string().min(1).max(512),
      name: z.string().trim().min(1).max(512),
      description: z.string().max(20_000),
      reviewed: z.boolean(),
      attributes: z
        .array(
          z
            .object({
              id: z.string().min(1).max(512),
              name: z.string().trim().min(1).max(512),
              description: z.string().max(20_000),
            })
            .strict(),
        )
        .max(20_000),
    })
    .strict(),
  z.object({ kind: z.literal("draft.clear"), projectId }).strict(),
  z.object({ kind: z.literal("activity.list") }).strict(),
]);
export type Command = z.infer<typeof commandSchema>;
export type Reply =
  | { kind: "app.health"; report: ApplicationHealthReport }
  | AiReply
  | AssistReply
  | z.infer<typeof mappingPreviewSchema>
  | {
      kind: "projects";
      projects: ProjectSummary[];
      issues: { id: string; message: string; recoverable: boolean }[];
    }
  | { kind: "project"; project: Project }
  | {
      kind: "export";
      filename: string;
      text: string;
      excludedSampleValues: number;
    }
  | { kind: "prefs"; prefs: WorkspacePrefs }
  | { kind: "draft"; draft: TermDraft | null }
  | { kind: "activity"; entries: ActivityEntry[] };
export type Result =
  { ok: true; value: Reply } | { ok: false; code: string; message: string };
export type Bridge = {
  mode: "desktop" | "preview";
  execute: (command: Command) => Promise<Result>;
};
export const replySchema = z.discriminatedUnion("kind", [
  ...aiReplies,
  ...assistReplies,
  mappingPreviewSchema,
  z.object({ kind: z.literal("app.health"), report: healthSchema }),
  z.object({ kind: z.literal("project"), project: projectSchema }),
  z.object({
    kind: z.literal("projects"),
    projects: z.array(
      projectSchema.omit({ model: true, reviewedTermIds: true, mapping:true }).extend({
        tableCount: z.number(),
        termCount: z.number(),
        reviewedCount: z.number(),
      }),
    ),
    issues: z.array(
      z.object({
        id: z.string(),
        message: z.string(),
        recoverable: z.boolean(),
      }),
    ),
  }),
  z.object({
    kind: z.literal("export"),
    filename: z.string(),
    text: z.string(),
    excludedSampleValues: z.number(),
  }),
]);
export const resultSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), value: replySchema }),
  z.object({ ok: z.literal(false), code: z.string(), message: z.string() }),
]);
