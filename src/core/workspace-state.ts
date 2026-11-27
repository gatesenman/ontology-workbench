import { promises as fs, constants } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AppError } from "./model.js";

export const prefsSchema = z
  .object({
    version: z.literal(1),
    guideDismissed: z.boolean(),
  })
  .strict();
export type WorkspacePrefs = z.infer<typeof prefsSchema>;

export const termDraftSchema = z
  .object({
    version: z.literal(1),
    projectId: z.uuid(),
    projectRevision: z.number().int().nonnegative(),
    termId: z.string().min(1).max(512),
    updatedAt: z.string(),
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
  .strict();
export type TermDraft = z.infer<typeof termDraftSchema>;

export const activityEntrySchema = z
  .object({
    at: z.string(),
    level: z.enum(["info", "error"]),
    code: z.string().min(1).max(64),
    message: z.string().min(1).max(2000),
    hint: z.string().max(2000).optional(),
  })
  .strict();
export type ActivityEntry = z.infer<typeof activityEntrySchema>;

const MAX_ACTIVITY = 80;
const defaultPrefs = (): WorkspacePrefs => ({ version: 1, guideDismissed: false });

export class WorkspaceState {
  constructor(private readonly root: string) {}
  async init(): Promise<void> {
    await fs.mkdir(this.root, { recursive: true, mode: 0o700 });
    await fs.mkdir(this.draftDir(), { recursive: true, mode: 0o700 });
  }
  private prefsFile(): string {
    return path.join(this.root, "prefs.json");
  }
  private activityFile(): string {
    return path.join(this.root, "activity.json");
  }
  private draftDir(): string {
    return path.join(this.root, "drafts");
  }
  private draftFile(projectId: string): string {
    if (!z.uuid().safeParse(projectId).success)
      throw new AppError("INVALID_ID", "项目 ID 无效。");
    return path.join(this.draftDir(), `${projectId}.json`);
  }
  private async atomicWrite(filename: string, text: string): Promise<void> {
    await fs.mkdir(path.dirname(filename), { recursive: true, mode: 0o700 });
    const temporary = path.join(path.dirname(filename), `.write-${randomUUID()}.tmp`);
    const handle = await fs.open(temporary, "wx", 0o600);
    try {
      await handle.writeFile(text);
      await handle.sync();
    } finally {
      await handle.close();
    }
    try {
      await fs.rename(temporary, filename);
    } finally {
      await fs.unlink(temporary).catch(() => undefined);
    }
  }
  async prefs(): Promise<WorkspacePrefs> {
    try {
      const raw = JSON.parse(await fs.readFile(this.prefsFile(), "utf8"));
      return prefsSchema.parse(raw);
    } catch {
      return defaultPrefs();
    }
  }
  async setPrefs(patch: Partial<Omit<WorkspacePrefs, "version">>): Promise<WorkspacePrefs> {
    const next = prefsSchema.parse({ ...(await this.prefs()), ...patch, version: 1 });
    await this.atomicWrite(this.prefsFile(), JSON.stringify(next));
    return next;
  }
  async getDraft(projectId: string): Promise<TermDraft | null> {
    const filename = this.draftFile(projectId);
    try {
      const stat = await fs.lstat(filename);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4 * 1024 * 1024)
        throw new Error("unsafe");
      const handle = await fs.open(
        filename,
        constants.O_RDONLY | (constants.O_NOFOLLOW || 0),
      );
      try {
        const draft = termDraftSchema.parse(JSON.parse(await handle.readFile("utf8")));
        if (draft.projectId !== projectId) return null;
        return draft;
      } finally {
        await handle.close();
      }
    } catch (error) {
      if (error instanceof AppError) throw error;
      return null;
    }
  }
  async saveDraft(
    input: Omit<TermDraft, "version" | "updatedAt">,
  ): Promise<TermDraft> {
    const draft = termDraftSchema.parse({
      ...input,
      version: 1,
      updatedAt: new Date().toISOString(),
    });
    await this.atomicWrite(this.draftFile(draft.projectId), JSON.stringify(draft));
    return draft;
  }
  async clearDraft(projectId: string): Promise<void> {
    await fs.unlink(this.draftFile(projectId)).catch(() => undefined);
  }
  async listActivity(): Promise<ActivityEntry[]> {
    try {
      const raw: unknown = JSON.parse(await fs.readFile(this.activityFile(), "utf8"));
      return z.array(activityEntrySchema).max(MAX_ACTIVITY).parse(raw);
    } catch {
      return [];
    }
  }
  async record(
    level: ActivityEntry["level"],
    code: string,
    message: string,
    hint?: string,
  ): Promise<void> {
    const entries = await this.listActivity();
    const entry = activityEntrySchema.parse({
      at: new Date().toISOString(),
      level,
      code: code.slice(0, 64),
      message: message.slice(0, 2000),
      ...(hint ? { hint: hint.slice(0, 2000) } : {}),
    });
    entries.unshift(entry);
    await this.atomicWrite(
      this.activityFile(),
      JSON.stringify(entries.slice(0, MAX_ACTIVITY)),
    );
  }
}
