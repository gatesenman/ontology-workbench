import { promises as fs } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { AppError } from "../model.js";
import { ModelSettings, atomicJson } from "./settings.js";
import type {
  SettingsProvider,
  SecretProtector,
  ModelSnapshot,
} from "./settings.js";
import type { ModelConfig, ConfigStatus } from "./contracts.js";
import { LocalRuntime } from "./local-runtime.js";
export class ManagedSettings implements SettingsProvider {
  readonly local: LocalRuntime;
  private readonly online: ModelSettings;
  private mode: "local" | "online" = "local";
  private routeRevision = 0;
  constructor(
    private readonly root: string,
    bundle: string,
    protector?: SecretProtector,
  ) {
    this.online = new ModelSettings(root, protector);
    this.local = new LocalRuntime(
      bundle,
      path.join(root, "local-private-home"),
    );
  }
  get revision() {
    return this.routeRevision + this.online.revision;
  }
  async init() {
    await this.online.init();
    try {
      const saved = z
        .object({ version: z.literal(1), mode: z.enum(["local", "online"]) })
        .strict()
        .parse(
          JSON.parse(
            await fs.readFile(
              path.join(this.root, "provider-choice.json"),
              "utf8",
            ),
          ),
        );
      this.mode = saved.mode;
    } catch {
      /* Missing/corrupt choice fails safely to local, never auto-selects cloud. */
    }
    await this.local.inspect().catch(() => undefined);
  }
  status(): ConfigStatus {
    const cloud = this.online.status();
    if (this.mode === "online")
      return { ...cloud, mode: "online", local: this.local.status() };
    const local = this.local.status();
    return {
      ...cloud,
      mode: "local",
      config: {
        baseUrl: "",
        model: "ontology-local-qwen2.5-1.5b",
        timeoutSeconds: 120,
        allowLoopbackHttp: false,
        storage: "session",
      },
      hasKey: false,
      keyState: "unconfigured",
      ready: ["idle", "running"].includes(local.state),
      local,
    };
  }
  snapshot(): ModelSnapshot {
    if (this.mode === "online")
      return { ...this.online.snapshot(), revision: this.revision };
    if (!this.status().ready)
      throw new AppError("LOCAL_NOT_READY", this.local.status().detail);
    return { config: this.status().config, key: "", revision: this.revision };
  }
  async prepare(signal: AbortSignal): Promise<ModelSnapshot> {
    if (this.mode === "online") return this.snapshot();
    return { ...(await this.local.ensure(signal)), revision: this.revision };
  }
  async set(config: ModelConfig, key?: string, clear = false) {
    if (this.mode !== "online")
      throw new AppError(
        "LOCAL_CONFIG",
        "本地模型无需地址、模型 ID 或密钥。请先主动选择在线模型再配置。",
      );
    await this.online.set(config, key, clear);
    return this.status();
  }
  async chooseMode(mode: "local" | "online") {
    await this.local.stop();
    await atomicJson(path.join(this.root, "provider-choice.json"), {
      version: 1,
      mode,
    });
    this.mode = mode;
    this.routeRevision++;
    return this.status();
  }
  async localControl(action: "check" | "stop") {
    if (action === "stop") await this.local.stop();
    else await this.local.inspect().catch(() => undefined);
    this.routeRevision++;
    return this.status();
  }
  async cancelRuntime() {
    if (this.mode === "local") await this.local.stop();
  }
  async shutdown() {
    await this.local.stop();
  }
}
