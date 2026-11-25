import { z } from 'zod';
const target = { projectId: z.uuid(), revision: z.number().int().nonnegative() };
export const assistCommands = [
    z.object({ kind: z.literal('assist.plan'), ...target, termId: z.string().min(1).max(512), attributeId: z.string().min(1).max(512) }).strict(),
    z.object({ kind: z.literal('assist.run'), id: z.uuid(), consent: z.literal(true) }).strict(),
    z.object({ kind: z.literal('assist.cancel'), id: z.uuid() }).strict(),
    z.object({ kind: z.literal('assist.apply'), id: z.uuid(), revision: z.number().int().nonnegative() }).strict(),
    z.object({ kind: z.literal('assist.undo'), id: z.uuid(), revision: z.number().int().nonnegative() }).strict(),
    z.object({ kind: z.literal('assist.rules'), ...target }).strict(),
] as const;
export const assistPlanSchema = z.object({ id: z.uuid(), projectId: z.uuid(), revision: z.number().int(), termId: z.string(), attributeId: z.string(), path: z.string(), before: z.string(), body: z.string(), mode: z.enum(['local', 'online']), model: z.string(), destination: z.string(), expiresAt: z.string(), readiness: z.enum(['sendable', 'unconfigured']), notice: z.string() });
export const assistProposalSchema = z.object({ id: z.uuid(), projectId: z.uuid(), revision: z.number().int(), termId: z.string(), attributeId: z.string(), path: z.string(), before: z.string(), after: z.string().min(30).max(1200), model: z.string(), mode: z.enum(['local', 'online']), notice: z.string() });
export const ruleIssueSchema = z.object({ termId: z.string(), attributeId: z.string(), path: z.string(), rule: z.enum(['duplicate-name', 'missing-definition']), message: z.string() });
export const assistReplies = [z.object({ kind: z.literal('assist.plan'), plan: assistPlanSchema }), z.object({ kind: z.literal('assist.proposal'), proposal: assistProposalSchema }), z.object({ kind: z.literal('assist.rules'), issues: z.array(ruleIssueSchema).max(500), truncated: z.boolean() }), z.object({ kind: z.literal('assist.cancelled'), id: z.uuid() })] as const;
export type AssistCommand = z.infer<(typeof assistCommands)[number]>;
export type AssistReply = z.infer<(typeof assistReplies)[number]>;
export type AssistPlan = z.infer<typeof assistPlanSchema>;
export type AssistProposal = z.infer<typeof assistProposalSchema>;
