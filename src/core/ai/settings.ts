import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AppError } from "../model.js";
import { modelConfigSchema } from "./contracts.js";
import type { ConfigStatus, ModelConfig } from "./contracts.js";

export interface SecretProtector {
  available(): boolean;
  encrypt(value: string): Buffer;
  decrypt(value: Buffer): string;
}
export async function atomicJson(
  filename: string,
  value: unknown,
): Promise<void> {
  const temporary = filename + "." + randomUUID() + ".tmp";
  try {
    await fs.writeFile(temporary, JSON.stringify(value), {
      mode: 0o600,
      flag: "wx",
    });
    await fs.rename(temporary, filename);
  } finally {
    await fs.rm(temporary, { force: true }).catch(() => undefined);
  }
}
export function endpointFor(config: ModelConfig): string {
  let url: URL;
  try {
    url = new URL(config.baseUrl);
  } catch {
    throw new AppError("ENDPOINT", "服务地址必须是完整的 HTTPS URL。");
  }
  const loopback = ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && loopback && config.allowLoopbackHttp))
  )
    throw new AppError(
      "ENDPOINT",
      "只允许 HTTPS，或明确启用的回环 HTTP；禁止 URL 凭据、查询参数、片段和跳转。",
    );
  url.pathname = url.pathname.replace(/\/+$/, "") + "/chat/completions";
  return url.href;
}
const persistedSchema = z
  .object({
    version: z.literal(1),
    config: modelConfigSchema,
    encryptedKey: z.string().max(20000).optional(),
  })
  .strict();
export type ModelSnapshot = {config:ModelConfig;key:string;revision:number};
export interface SettingsProvider {
 readonly revision:number;init():Promise<void>;status():ConfigStatus;
 set(config:ModelConfig,key?:string,clear?:boolean):Promise<ConfigStatus>;snapshot():ModelSnapshot;
 prepare(signal:AbortSignal):Promise<ModelSnapshot>;chooseMode(mode:'local'|'online'):Promise<ConfigStatus>;
 localControl(action:'check'|'stop'):Promise<ConfigStatus>;cancelRuntime():Promise<void>;shutdown():Promise<void>;
}
export class ModelSettings implements SettingsProvider {
  private config: ModelConfig = {
    baseUrl: "",
    model: "",
    timeoutSeconds: 60,
    allowLoopbackHttp: false,
    storage: "session",
  };
  private key = "";
  private locked = false;
  revision = 0;
  constructor(
    private readonly root: string,
    private readonly protector?: SecretProtector,
  ) {}
  private get filename() {
    return path.join(this.root, "model-settings.json");
  }
  async init(): Promise<void> {
    await fs.mkdir(this.root, { recursive: true, mode: 0o700 });
    const rootStat = await fs.lstat(this.root);
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink())
      throw new AppError("UNSAFE_STORAGE", "配置目录无效。");
    try {
      const stat = await fs.lstat(this.filename);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 32768)
        throw new Error("invalid settings");
      const saved = persistedSchema.parse(
        JSON.parse(await fs.readFile(this.filename, "utf8")),
      );
      if (saved.config.baseUrl) endpointFor(saved.config);
      this.config = saved.config;
      if (saved.encryptedKey && saved.config.storage === "system") {
        this.locked = true;
        if (this.protector?.available()) {
          try {
            this.key = this.protector.decrypt(
              Buffer.from(saved.encryptedKey, "base64"),
            );
            this.locked = !this.key;
          } catch {
            /* Fail closed; never report raw key/decryption exceptions. */
          }
        }
      }
    } catch (error) {
      if (!(
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "ENOENT"
      ))
        this.locked = true;
    }
  }
  status(): ConfigStatus {
    return {
      mode: "online",
      config: { ...this.config },
      hasKey: !!this.key,
      ready: !!this.key && !!this.config.model && !!this.config.baseUrl,
      systemStorageAvailable: this.protector?.available() ?? false,
      keyState: this.locked
        ? "locked"
        : this.key
          ? this.config.storage
          : "unconfigured",
    };
  }
  async set(
    config: ModelConfig,
    suppliedKey?: string,
    clear = false,
  ): Promise<ConfigStatus> {
    if (config.baseUrl) endpointFor(config);
    // Switching endpoint/model invalidates outstanding consent, even if the key is unchanged.
    const nextKey = clear
      ? ""
      : suppliedKey ||
        (config.baseUrl &&
        this.config.baseUrl &&
        endpointFor(config) === endpointFor(this.config)
          ? this.key
          : "");
    if (config.storage === "system" && !this.protector?.available())
      throw new AppError(
        "SECRET_STORAGE",
        "系统加密不可用。请选择仅本次会话，密钥不会以明文落盘。",
      );
    const encryptedKey =
      config.storage === "system" && nextKey
        ? this.protector!.encrypt(nextKey).toString("base64")
        : undefined;
    await atomicJson(this.filename, {
      version: 1,
      config,
      ...(encryptedKey ? { encryptedKey } : {}),
    });
    this.config = { ...config };
    this.key = nextKey;
    this.locked = false;
    this.revision++;
    return this.status();
  }
  async prepare(_signal:AbortSignal):Promise<ModelSnapshot>{return this.snapshot();}
  async chooseMode(mode:'local'|'online'):Promise<ConfigStatus>{if(mode==='local')throw new AppError('LOCAL_NOT_BUNDLED','这个测试/适配器运行环境不含本地引擎。');return this.status();}
  async localControl(_action:'check'|'stop'):Promise<ConfigStatus>{throw new AppError('LOCAL_NOT_BUNDLED','这个运行环境不含本地引擎。');}
  async cancelRuntime():Promise<void>{}
  async shutdown():Promise<void>{}
  snapshot(): ModelSnapshot {
    if (!this.key || !this.config.model || !this.config.baseUrl)
      throw new AppError(
        "MODEL_UNCONFIGURED",
        "尚未配置完整的服务地址、模型名称与密钥。未发送任何数据。",
      );
    return {
      config: { ...this.config },
      key: this.key,
      revision: this.revision,
    };
  }
}
