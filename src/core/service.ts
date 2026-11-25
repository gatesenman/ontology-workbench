import {AssistanceEngine} from "./assistance/engine.js";
import {MappingEngine,parseBackup} from "./mapping/engine.js";
import {emptyMapping} from "./mapping/state.js";
import { AppError, emptyModel } from "./model.js";
import { commandSchema } from "./protocol.js";
import type { Result, Reply } from "./protocol.js";
import { ProjectStore } from "./store.js";
import { importFile } from "./importer.js";
import { exportNative } from "./interchange.js";
import { demoModel } from "./demo.js";

import type { GenerationEngine } from "./ai/engine.js";
import type { ApplicationHealth } from "./health.js";
export class DesktopService {
  readonly mappings:MappingEngine;
  readonly assistance:AssistanceEngine;
  constructor(
    private readonly store: ProjectStore,
    private readonly generation?: GenerationEngine,
    private readonly health?: ApplicationHealth,
  ) {this.mappings=new MappingEngine(store);this.assistance=new AssistanceEngine(store,generation);}
  async execute(raw: unknown): Promise<Result> {
    const input = commandSchema.safeParse(raw);
    if (!input.success)
      return {
        ok: false,
        code: "INVALID_INPUT",
        message: "输入无效或超出长度限制。请检查项目名称、文件或模型配置。",
      };
    const command = input.data;
    try {
      const readOnly = new Set([
        "app.health",
        "app.health.refresh",
        "list",
        "open",
        "export",
        "ai.config.get",
        "ai.jobs",
        "ai.job.get",
        "ai.cancel",
        "mapping.get", "mapping.cancel", "mapping.preview", "project.backup", "assist.rules", "assist.plan", "assist.cancel",
      ]);
      if (
        this.health?.current().status === "blocked" &&
        !readOnly.has(command.kind)
      )
        throw new AppError(
          "STARTUP_BLOCKED",
          "启动自检未通过，已阻止写入。请打开系统与诊断修复后重启软件；现有项目保持不变。",
        );
      let value: Reply;
      switch (command.kind) {
        case "assist.plan":case "assist.run":case "assist.cancel":case "assist.apply":case "assist.undo":case "assist.rules":
          value=await this.assistance.execute(command);break;
        case "mapping.get": case "mapping.start": case "mapping.cancel": case "mapping.decide": case "mapping.retract": case "mapping.remove": case "mapping.preview": case "project.backup":
          value=await this.mappings.execute(command);break;
        case "app.health":
        case "app.health.refresh":
          if (!this.health)
            throw new AppError(
              "HEALTH_UNAVAILABLE",
              "此测试实例未启用启动诊断。",
            );
          value = {
            kind: "app.health",
            report:
              command.kind === "app.health.refresh"
                ? await this.health.run()
                : this.health.current(),
          };
          if (
            command.kind === "app.health.refresh" &&
            value.report.status !== "blocked"
          ) {
            await this.store.init();
            if (!this.generation) {
              this.health.warn(
                "restart-required",
                "模型服务尚未初始化",
                "启动故障修复后，请重启软件以载入模型适配器。基础本地项目功能可继续使用。",
              );
              value.report = this.health.current();
            }
          }
          break;
        case "ai.mode.set":
        case "ai.local.control":
        case "ai.config.get":
        case "ai.config.set":
        case "ai.plan":
        case "ai.start":
        case "ai.job.get":
        case "ai.jobs":
        case "ai.cancel":
          if (!this.generation)
            throw new AppError(
              "AI_UNAVAILABLE",
              "当前运行实例未启用模型适配器。",
            );
          value = await this.generation.execute(command);
          break;
        case "list":
          value = { kind: "projects", ...(await this.store.list()) };
          break;
        case "open":
          value = {
            kind: "project",
            project: await this.store.open(command.id),
          };
          break;
        case "create":
          value = {
            kind: "project",
            project: await this.store.create({
              name: command.name,
              source: "empty",
              sourceName: "",
              warnings: [],
              model: emptyModel(),
            }),
          };
          break;
        case "demo":
          value = {
            kind: "project",
            project: await this.store.create({
              name: "销售业务 · 合成演示",
              source: "demo",
              sourceName: "内置合成样例（非 AI 生成）",
              warnings: ["本项目为合成演示，非您的业务数据，未调用模型。"],
              model: demoModel(),
            }),
          };
          break;
        case "import": {
          if(/^[^/\\\x00-\x1f]+\.owproject$/i.test(command.filename)) {
            const backup=parseBackup(command.content);
            value={kind:"project",project:await this.store.create({name:command.name,source:"native",sourceName:command.filename,warnings:backup.warnings,model:backup.model,reviewedTermIds:backup.reviewedTermIds,mapping:backup.mapping})};break;
          }
          const imported = await importFile(command.filename, command.content);
          value = {
            kind: "project",
            project: await this.store.create({
              name: command.name,
              source: imported.source,
              sourceName: command.filename,
              warnings: imported.warnings,
              model: imported.model,
              mapping:{...emptyMapping(),declaredKeys:imported.declaredKeys},
            }),
          };
          break;
        }
        case "edit": {
          const project = await this.store.update(
            command.id,
            command.revision,
            (current) => {
              const term = current.model.semantic_layer.terms.find(
                (t) => t.id === command.termId,
              );
              if (!term)
                throw new AppError("NOT_FOUND", "术语不存在，请重新打开项目。");
              const ids = new Set(command.attributes.map((a) => a.id));
              if (
                ids.size !== command.attributes.length ||
                command.attributes.length !== term.columns_attributes.length ||
                term.columns_attributes.some((a) => !ids.has(a.id))
              )
                throw new AppError(
                  "INVALID_ATTRIBUTES",
                  "属性不属于当前术语，已拒绝保存。",
                );
              term.name = command.name;
              term.description = command.description;
              for (const attribute of term.columns_attributes) {
                const patch = command.attributes.find(
                  (a) => a.id === attribute.id,
                );
                if (patch) {
                  attribute.name = patch.name;
                  attribute.description = patch.description;
                }
              }
              current.reviewedTermIds = current.reviewedTermIds.filter(
                (id) => id !== command.termId,
              );
              if (command.reviewed)
                current.reviewedTermIds.push(command.termId);
              return current;
            },
          );
          value = { kind: "project", project };
          break;
        }
        case "export": {
          const project = await this.store.open(command.id);
          const exported = exportNative(project.model);
          value = {
            kind: "export",
            filename: `ontology-${project.id.slice(0, 8)}.yaml`,
            ...exported,
          };
          break;
        }
        case "recover":
          value = {
            kind: "project",
            project: await this.store.recover(command.id),
          };
          break;
        default: {
          const exhaustive: never = command;
          throw new Error(`Unhandled command ${exhaustive}`);
        }
      }
      return { ok: true, value };
    } catch (error) {
      if (error instanceof AppError)
        return { ok: false, code: error.code, message: error.message };
      // Do not leak file paths, imported content, or raw exceptions through transports.
      return {
        ok: false,
        code: "LOCAL_IO_ERROR",
        message:
          "本地操作失败，请检查磁盘空间和目录权限。未提交的修改不会显示为已保存。",
      };
    }
  }
}
