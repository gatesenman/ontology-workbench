import { afterEach, describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { ProjectStore } from "../dist-node-v10/core/store.js";
import { DesktopService } from "../dist-node-v10/core/service.js";
import { WorkspaceState } from "../dist-node-v10/core/workspace-state.js";
import {
  importBasename,
  isOwprojectName,
  safeDownloadName,
} from "../dist-node-v10/core/filenames.js";
import { downloadFormat } from "../dist-node-v10/electron/download-format.js";
import { localEngineGuidance, startingGuidance } from "../dist-node-v10/core/ai/local-guidance.js";
import { commandSchema } from "../dist-node-v10/core/protocol.js";
import { configStatusSchema, planSchema } from "../dist-node-v10/core/ai/contracts.js";
import { demoModel } from "../dist-node-v10/core/demo.js";

const roots = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await fs.rm(root, { recursive: true, force: true });
});
async function setup() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ontology-iter-"));
  roots.push(root);
  const store = new ProjectStore(root);
  await store.init();
  const workspace = new WorkspaceState(path.join(root, "_workspace"));
  await workspace.init();
  return { root, store, workspace, service: new DesktopService(store, undefined, undefined, workspace) };
}
function unwrap(result) {
  expect(result.ok, result.ok ? "" : result.message).toBe(true);
  return result.value;
}

describe("import and download names stay Windows-safe", () => {
  it("treats a Windows path as a backup name by basename", () => {
    expect(importBasename("C:\\Users\\Admin\\备份.owproject")).toBe("备份.owproject");
    expect(isOwprojectName("C:\\Users\\Admin\\备份.owproject")).toBe(true);
    expect(isOwprojectName("model.yaml")).toBe(false);
  });
  it("sanitizes reserved and illegal download names", () => {
    expect(safeDownloadName('销售:项目', 'ontology-abcd1234', 'yaml')).toBe("销售_项目.yaml");
    expect(safeDownloadName("con", "ontology-abcd1234", "yaml")).toBe("ontology-abcd1234.yaml");
    expect(safeDownloadName("a/b\\c", "fb", "owproject")).toBe("a_b_c.owproject");
    expect(downloadFormat("销售_项目.yaml")?.extensions).toEqual(["yaml"]);
    expect(downloadFormat("aux.owproject")).toBeNull();
    expect(downloadFormat("file.")).toBeNull();
  });
});

describe("workspace prefs, unsaved drafts and activity log", () => {
  it("persists guide dismissal and term drafts, then restores only matching revisions", async () => {
    const { service, workspace } = await setup();
    expect(unwrap(await service.execute({ kind: "prefs.get" })).prefs.guideDismissed).toBe(false);
    expect(unwrap(await service.execute({ kind: "prefs.set", guideDismissed: true })).prefs.guideDismissed).toBe(true);
    expect((await workspace.prefs()).guideDismissed).toBe(true);
    const created = unwrap(await service.execute({ kind: "demo" })).project;
    const term = created.model.semantic_layer.terms[0];
    const saved = unwrap(
      await service.execute({
        kind: "draft.save",
        projectId: created.id,
        projectRevision: created.revision,
        termId: term.id,
        name: "恢复用术语",
        description: "未保存的释义",
        reviewed: false,
        attributes: term.columns_attributes.map((a) => ({
          id: a.id,
          name: a.name,
          description: "草稿释义",
        })),
      }),
    );
    expect(saved.draft.name).toBe("恢复用术语");
    const loaded = unwrap(await service.execute({ kind: "draft.get", projectId: created.id }));
    expect(loaded.draft.projectRevision).toBe(created.revision);
    expect(loaded.draft.description).toBe("未保存的释义");
    await service.execute({ kind: "draft.clear", projectId: created.id });
    expect(unwrap(await service.execute({ kind: "draft.get", projectId: created.id })).draft).toBeNull();
  });
  it("records a failed import in the activity log with a Chinese hint", async () => {
    const { service } = await setup();
    const failed = await service.execute({
      kind: "import",
      name: "坏文件",
      filename: "missing.ossie",
      content: Buffer.from("not-a-real-file").toString("base64"),
    });
    expect(failed.ok).toBe(false);
    expect(failed.code).toBe("UNSUPPORTED_FORMAT");
    const log = unwrap(await service.execute({ kind: "activity.list" }));
    expect(log.entries[0].code).toBe("UNSUPPORTED_FORMAT");
    expect(log.entries[0].message).toContain("只支持");
    expect(log.entries[0].hint).toContain(".owproject");
  });
  it("imports a backup even when the filename includes a Windows directory prefix", async () => {
    const { service } = await setup();
    const original = unwrap(await service.execute({ kind: "demo" })).project;
    const backup = unwrap(await service.execute({ kind: "project.backup", id: original.id }));
    expect(backup.filename.endsWith(".owproject")).toBe(true);
    expect(backup.filename).not.toMatch(/[<>:"/\\|?*]/);
    const restored = unwrap(
      await service.execute({
        kind: "import",
        name: "路径恢复",
        filename: "D:\\Users\\Admin\\Desktop\\" + backup.filename,
        content: Buffer.from(backup.text).toString("base64"),
      }),
    ).project;
    expect(restored.id).not.toBe(original.id);
    expect(restored.model).toEqual(original.model);
  });
});

describe("online model consent stays explicit", () => {
  it("rejects ai.start without consent and does not default missing mode to online", () => {
    const start = commandSchema.safeParse({ kind: "ai.start", planId: "00000000-0000-4000-8000-000000000000" });
    expect(start.success).toBe(false);
    const mode = planSchema.safeParse({
      readiness: "offline",
      blockingReasons: [],
      id: "00000000-0000-4000-8000-000000000000",
      expiresAt: new Date().toISOString(),
      endpoint: "",
      model: "",
      tableCount: 0,
      columnCount: 0,
      requestBytes: 0,
      requests: [],
      payloadSha256: "x",
      sourceRevision: 0,
    });
    expect(mode.success).toBe(true);
    expect(mode.data.mode).toBe("local");
    expect(configStatusSchema.safeParse({
      config: { baseUrl: "", model: "", timeoutSeconds: 60, allowLoopbackHttp: false, storage: "session" },
      hasKey: false,
      ready: false,
      systemStorageAvailable: false,
      keyState: "unconfigured",
    }).data.mode).toBe("local");
  });
  it("explains local engine failures without suggesting automatic fallback", () => {
    expect(localEngineGuidance("LOCAL_MISSING")).toContain("完整安装包");
    expect(localEngineGuidance("LOCAL_CORRUPT")).toContain("重装");
    expect(localEngineGuidance("")).toBeUndefined();
    expect(startingGuidance(5000)).toContain("5 秒");
  });
});

describe("export names include a sanitized title", () => {
  it("never emits a path or reserved device name", async () => {
    const { service, store } = await setup();
    const project = await store.create({
      name: 'CON:测试/项目',
      source: "empty",
      sourceName: "",
      warnings: [],
      model: demoModel(),
    });
    const exported = unwrap(await service.execute({ kind: "export", id: project.id }));
    expect(exported.filename).toBe("CON_测试_项目.yaml");
    expect(downloadFormat(exported.filename)?.extensions).toEqual(["yaml"]);
  });
});
