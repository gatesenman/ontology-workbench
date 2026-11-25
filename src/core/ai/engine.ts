import {emptyMapping} from "../mapping/state.js";
import { randomUUID, createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { AppError, emptyModel, tablesOf, validateModel } from "../model.js";
import type { Project, Term } from "../model.js";
import { ProjectStore } from "../store.js";
import { jobSchema } from "./contracts.js";
import type {
  AiCommand,
  AiReply,
  GenerationJob,
  GenerationPlan,
} from "./contracts.js";
import { atomicJson, endpointFor } from "./settings.js";
import {
  metadataOf,
  requestBody,
  callModel,
  parseProposal,
} from "./provider.js";
import type { SettingsProvider, ModelSnapshot } from "./settings.js";
import type { TableInput } from "./provider.js";

type PendingPlan = {
  public: GenerationPlan;
  project: Project;
  tables: TableInput[];
  settingsRevision: number;
};
const terminal = (job: GenerationJob) =>
  !["queued", "running", "cancelling"].includes(job.status);
const now = () => new Date().toISOString();
export class GenerationEngine {
  private plans = new Map<string, PendingPlan>();
  private jobs = new Map<string, GenerationJob>();
  private persistence: Promise<void> = Promise.resolve();
  private active:
    | { id: string; controller: AbortController; done: Promise<void> }
    | undefined;
  private starting = false;
  private auxiliary: {controller:AbortController;done:Promise<unknown>}|undefined;
  withAuxiliary<T>(controller:AbortController,revision:number,work:(snapshot:ModelSnapshot)=>Promise<T>):Promise<T>{
    if(this.active||this.starting||this.auxiliary)throw new AppError("MODEL_BUSY","模型正忙，请结束当前任务后再启动辅助。");
    const done=Promise.resolve().then(async()=>{try{if(this.settings.revision!==revision)throw new AppError("CONFIG_CHANGED","模型设置已变化，请重新预览并确认。");const snapshot=await this.settings.prepare(controller.signal);if(this.settings.revision!==revision||controller.signal.aborted)throw new AppError("CANCELLED","模型辅助已取消或设置变化。");return await work(snapshot);}finally{if(controller.signal.aborted)await this.settings.cancelRuntime();}});
    const entry={controller,done};this.auxiliary=entry;return done.finally(()=>{if(this.auxiliary===entry)this.auxiliary=undefined;});
  }
  constructor(
    private readonly root: string,
    private readonly store: ProjectStore,
    readonly settings: SettingsProvider,
  ) {}
  async init(): Promise<void> {
    await fs.mkdir(this.root, { recursive: true, mode: 0o700 });
    const rootStat = await fs.lstat(this.root);
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink())
      throw new AppError("UNSAFE_STORAGE", "任务目录无效。");
    await this.settings.init();
    for (const filename of await fs.readdir(this.root)) {
      if (
        !filename.endsWith(".json") ||
        !z.uuid().safeParse(filename.slice(0, -5)).success
      )
        continue;
      const target = path.join(this.root, filename);
      const stat = await fs.lstat(target);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 32768)
        continue;
      try {
        const job = jobSchema.parse(
          JSON.parse(await fs.readFile(target, "utf8")),
        );
        if (job.id + ".json" !== filename) continue;
        if (terminal(job)) this.jobs.set(job.id, job);
        else
          await this.save({
            ...this.base(job),
            status: "interrupted",
            finishedAt: now(),
          });
      } catch {
        /* Keep unreadable job files untouched; never auto-resume remote requests. */
      }
    }
  }
  private base(job: GenerationJob) {
    const {
      id,
      sourceProjectId,
      sourceRevision,
      createdAt,
      endpoint,
      model,
      tableTotal,
      completedTables,
      payloadSha256,
    } = job;
    return {
      id,
      sourceProjectId,
      sourceRevision,
      createdAt,
      endpoint,
      model,
      tableTotal,
      completedTables,
      payloadSha256,
    };
  }
  private save(job: GenerationJob): Promise<void> {
    this.jobs.set(job.id, job);
    const write = this.persistence.then(() =>
      atomicJson(path.join(this.root, job.id + ".json"), job),
    );
    this.persistence = write.catch(() => undefined);
    return write;
  }
  private get(id: string): GenerationJob {
    const job = this.jobs.get(id);
    if (!job) throw new AppError("JOB_NOT_FOUND", "未找到本地生成任务。");
    return job;
  }
  async execute(command: AiCommand): Promise<AiReply> {
    // A terminal record may be visible while its durable write is still settling.
    // Do not expose "finished" with the inference slot still reserved to the next command.
    const finishing = this.active;
    if (finishing && terminal(this.get(finishing.id))) await finishing.done;
    switch (command.kind) {
      case "ai.mode.set":
      case "ai.local.control":
        if (this.active || this.starting || this.auxiliary)
          throw new AppError(
            "MODEL_BUSY",
            "请先取消或完成当前任务，再切换/检查模型。",
          );
        return {
          kind: "ai.config",
          status:
            command.kind === "ai.mode.set"
              ? await this.settings.chooseMode(command.mode)
              : await this.settings.localControl(command.action),
        };
      case "ai.config.get":
        return { kind: "ai.config", status: this.settings.status() };
      case "ai.config.set":
        if (this.active || this.starting || this.auxiliary)
          throw new AppError(
            "MODEL_BUSY",
            "请先结束当前生成任务，再修改模型设置。",
          );
        return {
          kind: "ai.config",
          status: await this.settings.set(
            command.config,
            command.apiKey,
            command.clearKey,
          ),
        };
      case "ai.plan":
        return { kind: "ai.plan", plan: await this.plan(command) };
      case "ai.start":
        return { kind: "ai.job", job: await this.start(command.planId) };
      case "ai.job.get":
        return { kind: "ai.job", job: this.get(command.id) };
      case "ai.jobs":
        return {
          kind: "ai.jobs",
          jobs: [...this.jobs.values()].sort((a, b) =>
            b.createdAt.localeCompare(a.createdAt),
          ),
        };
      case "ai.cancel": {
        const job = this.get(command.id);
        if (terminal(job)) return { kind: "ai.job", job };
        if (job.status === "running" && job.stage === "saving")
          throw new AppError(
            "COMMITTING",
            "草稿正在本地提交，已无法取消。原项目始终不变。",
          );
        if (this.active?.id === job.id) {
          this.active.controller.abort();
          void this.settings.cancelRuntime();
        }
        await this.save({ ...this.base(job), status: "cancelling" });
        return { kind: "ai.job", job: this.get(job.id) };
      }
    }
  }
  private async plan(
    command: Extract<AiCommand, { kind: "ai.plan" }>,
  ): Promise<GenerationPlan> {
    const status = this.settings.status();
    if(status.mode==="local" && command.instructions.trim())throw new AppError("LOCAL_CONTEXT","轻量本地模型当前仅依据表字段元数据，不支持业务背景；请留空，或主动选择在线模型。输入内容未发送。");
    const snapshot = {
      config: status.config,
      revision: this.settings.revision,
    };
    const project = await this.store.open(command.projectId);
    if (project.revision !== command.revision)
      throw new AppError("CONFLICT", "项目已更新，请重新打开后预览发送范围。");
    const ids = new Set(command.tableIds);
    const tables = tablesOf(project.model).filter((t) => ids.has(t.id));
    if (
      ids.size !== command.tableIds.length ||
      tables.length !== ids.size ||
      tables.some((t) => t.columns.length === 0)
    )
      throw new AppError(
        "AI_TABLES",
        "请选择 1–10 张当前项目中有字段的表，不允许重复。",
      );
    const count = tables.reduce((n, t) => n + t.columns.length, 0);
    if (
      status.mode === "local" &&
      (tables.length > 4 ||
        count > 64 ||
        tables.some((t) => t.columns.length > 32))
    )
      throw new AppError(
        "LOCAL_LIMIT",
        "轻量本地模型每次最多4张表、共64字段，单表32字段；请分批生成。",
      );
    if (count > 200)
      throw new AppError(
        "AI_LIMIT",
        "首版一次最多 10 张表、合计 200 个字段；请分批生成。",
      );
    const selectedColumns = new Set(
      tables.flatMap((t) => t.columns.map((c) => c.id)),
    );
    const metadata = tables.map((t) =>
      metadataOf(
        t,
        project.model.data_layer.foreign_keys.filter(
          (fk) =>
            t.columns.some((c) => c.id === fk.source_column_id) &&
            selectedColumns.has(fk.target_column_id),
        ),
      ),
    );
    const requests = await Promise.all(
      metadata.map(async (t) => ({
        tableId: t.table_id,
        body: await requestBody(snapshot.config.model, t, command.instructions,status.mode),
      })),
    );
    const bytes = requests.reduce((n, r) => n + Buffer.byteLength(r.body), 0);
    if (bytes > 128 * 1024)
      throw new AppError(
        "AI_LIMIT",
        "发送内容超过 128 KiB，请减少表或缩短背景说明。",
      );
    const id = randomUUID();
    const result: GenerationPlan = {
      mode: status.mode,
      readiness: status.ready ? "sendable" : "offline",
      blockingReasons:
        status.mode === "local"
          ? status.ready
            ? []
            : [status.local?.detail ?? "本地模型未就绪"]
          : [
              ...(!status.config.baseUrl ? ["尚未选择服务地址"] : []),
              ...(!status.config.model
                ? ["尚未填写模型 ID，模板中未包含 model 字段"]
                : []),
              ...(!status.hasKey ? ["尚未配置密钥"] : []),
            ],
      id,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      endpoint:
        status.mode === "local"
          ? "内置本地 CPU 模型 · 不发送到外部服务"
          : snapshot.config.baseUrl
            ? endpointFor(snapshot.config)
            : "",
      model: snapshot.config.model,
      tableCount: tables.length,
      columnCount: count,
      requestBytes: bytes,
      requests,
      payloadSha256: createHash("sha256")
        .update(requests.map((r) => r.body).join("\n"))
        .digest("hex"),
      sourceRevision: project.revision,
    };
    for (const [key, value] of this.plans)
      if (Date.parse(value.public.expiresAt) < Date.now())
        this.plans.delete(key);
    // Bound in-memory unconfirmed payloads; no prompts, rows or secrets are stored in job history.
    if (this.plans.size >= 20)
      this.plans.delete(this.plans.keys().next().value!);
    this.plans.set(id, {
      public: result,
      project,
      tables: metadata,
      settingsRevision: snapshot.revision,
    });
    return result;
  }
  private async start(planId: string): Promise<GenerationJob> {
    if (this.active || this.starting || this.auxiliary)
      throw new AppError(
        "MODEL_BUSY",
        "已有生成任务运行中。不会并发发起重复推理。",
      );
    const plan = this.plans.get(planId);
    this.plans.delete(planId);
    if (!plan || Date.parse(plan.public.expiresAt) < Date.now())
      throw new AppError(
        "CONSENT_EXPIRED",
        "发送预览已失效或用过，请重新预览并明确同意。",
      );
    if (plan.public.readiness !== "sendable")
      throw new AppError(
        "PREVIEW_ONLY",
        "这是仅本机的离线内容预览，不能发送。请保存完整配置后重新预览并确认。",
      );
    this.starting = true;
    try {
      const snapshot = this.settings.snapshot();
      const latest = await this.store.open(plan.project.id);
      if (
        latest.revision !== plan.project.revision ||
        snapshot.revision !== plan.settingsRevision
      )
        throw new AppError(
          "CONSENT_STALE",
          "项目或模型设置已改变，之前的发送同意失效。请重新预览。",
        );
      const job: GenerationJob = {
        id: randomUUID(),
        sourceProjectId: plan.project.id,
        sourceRevision: plan.project.revision,
        createdAt: now(),
        endpoint: plan.public.endpoint,
        model: snapshot.config.model,
        tableTotal: plan.tables.length,
        completedTables: 0,
        payloadSha256: plan.public.payloadSha256,
        status: "queued",
      };
      await this.save(job);
      const active = {
        id: job.id,
        controller: new AbortController(),
        done: Promise.resolve(),
      };
      this.active = active;
      active.done = this.run(
        job,
        plan,
        snapshot,
        active.controller.signal,
      ).finally(() => {
        if (this.active === active) this.active = undefined;
      });
      return job;
    } finally {
      this.starting = false;
    }
  }
  private async run(
    initial: GenerationJob,
    plan: PendingPlan,
    snapshot: ModelSnapshot,
    signal: AbortSignal,
  ): Promise<void> {
    let base = this.base(initial);
    const check = () => {
      if (signal.aborted) throw new AppError("CANCELLED", "已取消。");
    };
    // Whole-job deadline prevents an unbounded queue of per-table requests.
    const overall = AbortSignal.timeout(180000);
    const combined = AbortSignal.any([signal, overall]);
    try {
      await this.save({ ...base, status: "running", stage: "requesting" });
      snapshot = await this.settings.prepare(combined);
      const terms: Term[] = [];
      for (let i = 0; i < plan.tables.length; i++) {
        check();
        await this.save({ ...base, status: "running", stage: "requesting" });
        check();
        const output = await callModel(
          snapshot.config,
          snapshot.key,
          plan.public.requests[i]!.body,
          combined,
        );
        check();
        await this.save({ ...base, status: "running", stage: "validating" });
        check();
        if (snapshot.key && JSON.stringify(output).includes(snapshot.key))
          throw new AppError(
            "MODEL_SECRET_ECHO",
            "服务响应疑似回显鉴权信息，已拒绝保存原文。",
          );
        terms.push(...parseProposal(output, plan.tables[i]!, initial.id));
        base = { ...base, completedTables: i + 1 };
      }
      check();
      if (overall.aborted)
        throw new AppError("MODEL_TIMEOUT", "任务超过 180 秒总时限。");
      const model = emptyModel();
      model.data_layer = structuredClone(plan.project.model.data_layer);
      for (const t of tablesOf(model))
        for (const c of t.columns) c.sample_values = [];
      model.semantic_layer.terms = terms;
      validateModel(model);
      // Commit boundary: cancellation is refused from here; source is never edited.
      await this.save({ ...base, status: "running", stage: "saving" });
      const candidate = await this.store.create({
        name: plan.project.name.slice(0, 60) + " · AI生成",
        source: "ai",
        sourceName: `Chat Completions · ${snapshot.config.model}`.slice(0, 256),
        warnings: [
          "历史来源：模型服务返回的术语草稿，不是上游完整编译结果；当前审核状态见实时计数。",
          "本项目仅复制原结构（不含样例值）与新生成术语；原术语、SQL、概念未复制，原项目未修改。",
          `本地任务 ${initial.id}；源项目 ${plan.project.id}，修订 ${plan.project.revision}；仅所选 ${plan.tables.length} 张表生成术语。`,
        ],
        model,
        mapping:{...emptyMapping(),declaredKeys:structuredClone(plan.project.mapping.declaredKeys)},
      });
      await this.save({
        ...base,
        status: "succeeded",
        resultProjectId: candidate.id,
        finishedAt: now(),
      });
    } catch (error) {
      try {
        if (signal.aborted)
          await this.save({ ...base, status: "cancelled", finishedAt: now() });
        else {
          const failure = overall.aborted
            ? new AppError(
                "MODEL_TIMEOUT",
                "任务超过 180 秒总时限。不会自动重试。",
              )
            : error instanceof AppError
              ? error
              : new AppError(
                  "GENERATION_LOCAL",
                  "本地草稿或任务记录保存失败。请检查磁盘和项目列表，原项目未改动。",
                );
          await this.save({
            ...base,
            status: "failed",
            finishedAt: now(),
            errorCode: failure.code,
            message: failure.message,
          });
        }
      } catch {
        /* No raw errors or request bodies are logged. */
      }
    }
  }
  async shutdown(): Promise<void> {
    this.auxiliary?.controller.abort();
    await this.auxiliary?.done.catch(()=>undefined);
    this.active?.controller.abort();
    await this.active?.done;
    await this.persistence;
    await this.settings.shutdown();
    this.plans.clear();
  }
}
