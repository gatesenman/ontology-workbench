import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import initSqlJs from "sql.js";
import { z } from "zod";
import { importFile } from "./importer.js";
import { tablesOf } from "./model.js";
import { atomicJson } from "./ai/settings.js";
import type { ApplicationHealthReport } from "./health-contracts.js";
const require = createRequire(import.meta.url);
const stateSchema = z
  .object({ format: z.literal(1), lastRunVersion: z.string().max(100) })
  .strict();
export class ApplicationHealth {
  private latest: ApplicationHealthReport | undefined;
  private pending: Promise<ApplicationHealthReport> | undefined;
  constructor(
    private readonly root: string,
    private readonly version: string,
    private readonly projectDirectory = path.join(root, "projects"),
  ) {}
  warn(id: string, label: string, message: string): void {
    if (!this.latest) return;
    this.latest.checks.push({ id, label, state: "warning", message });
    if (this.latest.status === "ready") this.latest.status = "degraded";
  }
  current(): ApplicationHealthReport {
    if (!this.latest) throw new Error("Health has not initialized");
    return structuredClone(this.latest);
  }
  async run(): Promise<ApplicationHealthReport> {
    if (this.pending) return this.pending;
    this.pending = this.inspect().finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }
  private async inspect(): Promise<ApplicationHealthReport> {
    const checks: ApplicationHealthReport["checks"] = [];
    const add = (
      id: string,
      label: string,
      state: "pass" | "warning" | "fail",
      message: string,
    ) => checks.push({ id, label, state, message });
    let storageOk = false,
      firstRun = false,
      upgradeFrom: string | null = null,
      stateOk = false;
    try {
      await fs.mkdir(this.root, { recursive: true, mode: 0o700 });
      const stat = await fs.lstat(this.root);
      if (!stat.isDirectory() || stat.isSymbolicLink())
        throw new Error("unsafe root");
      await fs.mkdir(this.projectDirectory, { recursive: true, mode: 0o700 });
      const projectStat = await fs.lstat(this.projectDirectory);
      if (!projectStat.isDirectory() || projectStat.isSymbolicLink())
        throw new Error("unsafe projects");
      const target = path.join(
        this.projectDirectory,
        `.health-${randomUUID()}.tmp`,
      );
      try {
        const handle = await fs.open(target, "wx", 0o600);
        try {
          await handle.writeFile("local-storage-health");
          await handle.sync();
        } finally {
          await handle.close();
        }
        if ((await fs.readFile(target, "utf8")) !== "local-storage-health")
          throw new Error("readback");
      } finally {
        await fs.rm(target, { force: true });
      }
      storageOk = true;
      add(
        "storage",
        "本地项目存储",
        "pass",
        "应用已自动初始化用户目录，原子写入前的读写探针通过。项目内容保存在本机，未做全项目加密。",
      );
    } catch {
      add(
        "storage",
        "本地项目存储",
        "fail",
        "无法初始化或读写应用目录。请检查当前账户权限、磁盘空间及安全软件拦截；不要关闭安全软件。现有项目不会被覆盖。",
      );
    }
    if (storageOk) {
      const stateFile = path.join(this.root, "app-state.json");
      try {
        const stat = await fs.lstat(stateFile);
        if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4096)
          throw new Error("state invalid");
        const previous = stateSchema.parse(
          JSON.parse(await fs.readFile(stateFile, "utf8")),
        );
        stateOk = true;
        if (previous.lastRunVersion !== this.version)
          upgradeFrom = previous.lastRunVersion;
        add(
          "format",
          "项目格式与升级",
          "pass",
          upgradeFrom
            ? `检测到程序版本变化：${upgradeFrom} → ${this.version}。本版继续使用项目格式 1，不自动迁移或删除项目。`
            : "项目格式 1 可读；没有待执行的迁移，也没有自动更新下载。",
        );
      } catch (error) {
        if (
          error &&
          typeof error === "object" &&
          "code" in error &&
          error.code === "ENOENT"
        ) {
          firstRun = true;
          stateOk = true;
          add(
            "format",
            "项目格式与升级",
            "pass",
            "首次启动，将自动建立格式版本记录。已有项目不会被清除。",
          );
        } else
          add(
            "format",
            "项目格式与升级",
            "fail",
            "应用状态格式过新或记录损坏，已阻止写入。请使用匹配版本或恢复完整备份；不会擅自降级和覆盖。",
          );
      }
      try {
        const stat = await fs.statfs(this.root);
        const free = BigInt(stat.bavail) * BigInt(stat.bsize);
        if (free < 10n * 1024n * 1024n)
          add(
            "disk",
            "可用磁盘空间",
            "fail",
            "可用空间少于 10 MiB，已阻止写入。请释放空间后重新检测。",
          );
        else if (free < 100n * 1024n * 1024n)
          add(
            "disk",
            "可用磁盘空间",
            "warning",
            "可用空间少于 100 MiB，后续导入或保存可能失败。",
          );
        else
          add(
            "disk",
            "可用磁盘空间",
            "pass",
            "检测到至少 100 MiB 可用空间；不代表任意大小项目都可保存。",
          );
      } catch {
        add(
          "disk",
          "可用磁盘空间",
          "warning",
          "系统未提供空间统计；读写探针已单独执行，请留意磁盘空间。",
        );
      }
    }
    try {
      const SQL = await initSqlJs({
        locateFile: () => require.resolve("sql.js/dist/sql-wasm.wasm"),
        useOldExtensionFunctions: false,
      });
      const db = new SQL.Database();
      let bytes: Uint8Array;
      try {
        db.run("CREATE TABLE app_health(id INTEGER PRIMARY KEY)");
        bytes = db.export();
      } finally {
        db.close();
      }
      const imported = await importFile(
        "app-health.sqlite",
        Buffer.from(bytes).toString("base64"),
      );
      if (tablesOf(imported.model).length !== 1)
        throw new Error("worker result");
      add(
        "embedded-engine",
        "内置 SQLite / WASM / worker",
        "pass",
        "安装包内的 SQLite WASM 创建合成库，并经隔离 worker 成功提取结构；不调用系统 Python、Node、数据库或终端。",
      );
    } catch {
      add(
        "embedded-engine",
        "内置 SQLite / WASM / worker",
        "fail",
        "内置解析器、worker 或 WASM 无法启动。请重新安装完整软件包；不要另装开发环境来掩盖缺失文件。",
      );
    }
    try {
      const prompt = await fs.readFile(
        new URL("../../resources/upstream-term-system.txt", import.meta.url),
        "utf8",
      );
      if (!prompt.length) throw new Error("empty prompt");
      add(
        "model-adapter",
        "内置模型协议资源",
        "pass",
        "术语提示与协议适配器已随程序提供。模型仍须在软件内配置；未检测网络，也未发送结构或调用模型。",
      );
    } catch {
      add(
        "model-adapter",
        "内置模型协议资源",
        "warning",
        "模型提示资源缺失。基础项目功能可用，但模型生成尚不可用，请重新安装完整包。",
      );
    }
    if (storageOk && stateOk && !checks.some((c) => c.state === "fail")) {
      try {
        await atomicJson(path.join(this.root, "app-state.json"), {
          format: 1,
          lastRunVersion: this.version,
        });
      } catch {
        add(
          "version-record",
          "版本记录",
          "fail",
          "无法保存应用版本状态，已阻止继续写入。请检查目录权限。",
        );
      }
    }
    this.latest = {
      status: checks.some((c) => c.state === "fail")
        ? "blocked"
        : checks.some((c) => c.state === "warning")
          ? "degraded"
          : "ready",
      checkedAt: new Date().toISOString(),
      version: this.version,
      platform: process.platform,
      arch: process.arch,
      electron: process.versions.electron ?? "not-electron-preview",
      bundledNode: process.versions.node,
      firstRun,
      upgradeFrom,
      storageFormat: 1,
      checks,
      networkPolicy: "explicit_model_consent_only",
    };
    return this.current();
  }
}
