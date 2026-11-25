import { z } from "zod";
const id = z.string().min(1).max(512);
const pair = z.object({ source: id, target: id }).strict();
export const proposalSchema = z.object({
    id, kind: z.enum(["concept", "relation", "merge"]), name: z.string().max(512),
    ownedEdges: z.array(z.string().max(2000)).max(20000).optional(),
    status: z.enum(["pending", "accepted", "rejected", "removed"]),
    termIds: z.array(id).max(10000), tableIds: z.array(id).max(2),
    columnIds: z.array(id).max(20000), pairs: z.array(pair).max(1000),
    evidence: z.array(z.string().max(2000)).max(20),
}).strict();
export type Proposal = z.infer<typeof proposalSchema>;
export const declaredKeySchema = z.object({ tableId: id, columnIds: z.array(id).min(1).max(1000), source: z.literal("sqlite-unique") }).strict();
export const mappingStateSchema = z.object({
    version: z.literal(1), historyTruncated: z.number().int().nonnegative().default(0), declaredKeys: z.array(declaredKeySchema).max(20000).default([]), fingerprint: z.string().max(128),
    job: z.discriminatedUnion("status", [
        z.object({ status: z.literal("idle") }).strict(),
        z.object({ status: z.enum(["running", "completed", "cancelled", "interrupted", "failed"]), id: z.uuid(), message: z.string().max(1000) }).strict(),
    ]),
    proposals: z.array(proposalSchema).max(30000),
    warnings: z.array(z.string().max(1000)).max(100),
    history: z.array(z.object({ at: z.iso.datetime(), action: z.enum(["scan", "accept", "reject", "remove", "cancel", "interrupted", "failed"]), proposalId: z.string().max(512), detail: z.string().max(1000) }).strict()).max(2000),
}).strict();
export type MappingState = z.infer<typeof mappingStateSchema>;
export const emptyMapping = (): MappingState => ({ version: 1, historyTruncated: 0, declaredKeys: [], fingerprint: "", job: { status: "idle" }, proposals: [], warnings: [], history: [] });
