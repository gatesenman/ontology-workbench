import path from "node:path";
import { ProjectStore } from "./store.js";
import { DesktopService } from "./service.js";
import { ManagedSettings } from "./ai/managed-settings.js";
import { ModelSettings } from "./ai/settings.js";
import type { SecretProtector } from "./ai/settings.js";
import { GenerationEngine } from "./ai/engine.js";
import { ApplicationHealth } from "./health.js";
import { WorkspaceState } from "./workspace-state.js";
export async function createRuntime(
  root: string,
  options: {
    version: string;
    protector?: SecretProtector;
    projectDirectory?: string;
    localBundleDirectory?:string;
  },
) {
  const health = new ApplicationHealth(
    root,
    options.version,
    options.projectDirectory,
  );
  await health.run();
  const store = new ProjectStore(
    options.projectDirectory ?? path.join(root, "projects"),
  );
  let generation: GenerationEngine | undefined;
  await store.init().catch(() => undefined);
  // A failed startup probe leaves diagnostics and read-only access available; never auto-repair user data.
  if (health.current().status !== "blocked") {
    await store.init();
    generation = new GenerationEngine(
      path.join(root, "ai-jobs"),
      store,
      options.localBundleDirectory ? new ManagedSettings(path.join(root,"settings"),options.localBundleDirectory,options.protector) : new ModelSettings(path.join(root, "settings"), options.protector),
    );
    try {
      await generation.init();
    } catch {
      generation = undefined;
      health.warn(
        "ai-storage",
        "模型配置初始化",
        "模型配置或任务记录目录无法初始化，基础项目功能仍可用。请检查目录权限并重启；未读取环境密钥，也不会发送数据。",
      );
    }
  }
  const workspace = new WorkspaceState(path.join(root, "workspace-state"));
  await workspace.init().catch(() => undefined);
  const service=new DesktopService(store,generation,health,workspace);
  if(health.current().status!=="blocked")await service.mappings.init();
  return {
    health,
    store,
    generation,
    service,
    shutdown: async () => {
      await service.mappings.shutdown();
      await generation?.shutdown();
    },
  };
}
