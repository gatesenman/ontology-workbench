import { promises as fs, constants } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AppError, projectSchema, summarize, validateModel, validateProject } from "./model.js";
import type { Project, ProjectSummary } from "./model.js";

export class ProjectStore {
  private pending: Promise<unknown> = Promise.resolve();
  constructor(private readonly root: string) {}
  async init(): Promise<void> {
    await fs.mkdir(this.root, { recursive: true, mode: 0o700 });
    const stat = await fs.lstat(this.root);
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw new AppError("UNSAFE_STORAGE", "项目目录必须是本地真实目录。");
  }
  private file(id: string, backup = false): string {
    if (!z.uuid().safeParse(id).success)
      throw new AppError("INVALID_ID", "项目 ID 无效。");
    return path.join(this.root, `${id}${backup ? ".bak" : ""}.json`);
  }
  private serial<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.pending.then(operation);
    this.pending = result.catch(() => undefined);
    return result;
  }
  private async read(id: string, backup = false): Promise<Project> {
    try {
      const filename = this.file(id, backup);
      const linkCheck = await fs.lstat(filename);
      if (linkCheck.isSymbolicLink() || !linkCheck.isFile())
        throw new Error("unsafe file");
      const handle = await fs.open(
        filename,
        constants.O_RDONLY | (constants.O_NOFOLLOW || 0),
      );
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size > 32 * 1024 * 1024)
          throw new Error("invalid size");
        const raw: unknown = JSON.parse(await handle.readFile("utf8"));
        const project = projectSchema.parse(raw);
        validateProject(project);
        if (
          project.id !== id ||
          new Set(project.reviewedTermIds).size !==
            project.reviewedTermIds.length ||
          project.reviewedTermIds.some(
            (term) =>
              !project.model.semantic_layer.terms.some((t) => t.id === term),
          )
        )
          throw new Error("invalid project identity");
        return project;
      } finally {
        await handle.close();
      }
    } catch (error) {
      if (error instanceof AppError && error.code === "INVALID_ID") throw error;
      throw new AppError(
        "PROJECT_UNREADABLE",
        "项目不存在或文件损坏。不会覆盖现有文件；可以尝试恢复上次保存的备份。",
      );
    }
  }
  private async atomicWrite(filename: string, text: string): Promise<void> {
    const temporary = path.join(this.root, `.write-${randomUUID()}.tmp`);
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
  async list(): Promise<{
    projects: ProjectSummary[];
    issues: { id: string; message: string; recoverable: boolean }[];
  }> {
    await this.pending;
    const projects: ProjectSummary[] = [];
    const issues: { id: string; message: string; recoverable: boolean }[] = [];
    for (const filename of await fs.readdir(this.root)) {
      const id = filename.replace(/\.json$/, "");
      if (!z.uuid().safeParse(id).success) continue;
      try {
        projects.push(summarize(await this.read(id)));
      } catch {
        let recoverable = false;
        try {
          await this.read(id, true);
          recoverable = true;
        } catch {
          /* Main project stays untouched. */
        }
        issues.push({
          id,
          message: "一个项目无法读取，原文件仍保留。",
          recoverable,
        });
      }
    }
    projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return { projects, issues };
  }
  async open(id: string): Promise<Project> {
    await this.pending;
    return this.read(id);
  }
  create(
    input: Omit<
      Project,
      "id" | "revision" | "createdAt" | "updatedAt" | "reviewedTermIds" | "mapping"
    > & Partial<Pick<Project,"mapping" | "reviewedTermIds">>,
  ): Promise<Project> {
    return this.serial(async () => {
      const now = new Date().toISOString();
      const project = projectSchema.parse({
        ...input,
        id: randomUUID(),
        revision: 0,
        createdAt: now,
        updatedAt: now,
        reviewedTermIds: input.reviewedTermIds ?? [],
      });
      validateProject(project);
      await this.atomicWrite(this.file(project.id), JSON.stringify(project));
      return project;
    });
  }
  update(
    id: string,
    revision: number,
    mutate: (project: Project) => Project,
  ): Promise<Project> {
    return this.serial(async () => {
      const old = await this.read(id);
      if (old.revision !== revision)
        throw new AppError(
          "CONFLICT",
          "项目已被其他窗口更新。请重新打开后再保存，避免覆盖。",
        );
      const project = projectSchema.parse({
        ...mutate(structuredClone(old)),
        id,
        revision: old.revision + 1,
        createdAt: old.createdAt,
        updatedAt: new Date().toISOString(),
      });
      validateProject(project);
      const text = JSON.stringify(project);
      if (Buffer.byteLength(text) > 32 * 1024 * 1024)
        throw new AppError("LIMIT", "项目超过本版保存限制。");
      await this.atomicWrite(this.file(id, true), JSON.stringify(old));
      await this.atomicWrite(this.file(id), text);
      return project;
    });
  }
  recover(id: string): Promise<Project> {
    return this.serial(async () => {
      try {
        await this.read(id);
        throw new AppError("NOT_CORRUPT", "当前项目可正常打开，无需恢复。");
      } catch (error) {
        if (error instanceof AppError && error.code === "NOT_CORRUPT")
          throw error;
      }
      const backup = await this.read(id, true);
      // Keep the damaged file for manual recovery; never delete it.
      const filename = this.file(id);
      const stat = await fs.lstat(filename);
      if (!stat.isFile() || stat.isSymbolicLink())
        throw new AppError("UNSAFE_STORAGE", "无法恢复链接或非普通文件。");
      await fs.rename(
        filename,
        path.join(this.root, `${id}.damaged-${randomUUID()}.json`),
      );
      await this.atomicWrite(filename, JSON.stringify(backup));
      return backup;
    });
  }
}
