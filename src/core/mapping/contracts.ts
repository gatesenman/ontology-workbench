import { z } from "zod";
const base = { id: z.uuid(), revision: z.number().int().nonnegative() };
export const mappingCommands = [
    z.object({ kind: z.literal("mapping.get"), id: z.uuid() }).strict(),
    z.object({ kind: z.literal("mapping.start"), ...base }).strict(),
    z.object({ kind: z.literal("mapping.cancel"), id: z.uuid() }).strict(),
    z.object({ kind: z.literal("mapping.decide"), ...base, proposalId: z.string().min(1).max(512), decision: z.enum(["accept", "reject"]), confirmUnverified: z.boolean() }).strict(),
    z.object({ kind: z.literal("mapping.retract"), ...base, proposalId: z.string().min(1).max(512) }).strict(),
    z.object({ kind: z.literal("mapping.remove"), ...base, conceptId: z.string().min(1).max(512) }).strict(),
    z.object({ kind: z.literal("mapping.preview"), id: z.uuid(), proposalId: z.string().min(1).max(512) }).strict(),
    z.object({ kind: z.literal("project.backup"), id: z.uuid() }).strict(),
];
export const mappingPreviewSchema = z.object({ kind: z.literal("mapping.preview"), sql: z.string(), executed: z.literal(false), warnings: z.array(z.string()) });
