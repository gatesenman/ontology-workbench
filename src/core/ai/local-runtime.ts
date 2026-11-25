import { fork, spawnSync } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { promises as fs, createReadStream } from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { AppError } from "../model.js";
import type { LocalState } from "./local-contracts.js";
const entrySchema = z.object({
  path: z
    .string()
    .regex(/^[a-zA-Z0-9_.\/-]+$/)
    .refine((p) => !p.split("/").includes("..")),
  bytes: z.number().int().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
const platformSchema = z
  .object({
    executable: entrySchema.shape.path,
    files: z.array(entrySchema).min(1),
    cpuProbe: entrySchema.shape.path.optional(),
    avx2Executable: entrySchema.shape.path.optional(),
  })
  .superRefine((p, c) => {
    for (const x of [p.executable, p.cpuProbe, p.avx2Executable])
      if (x && !p.files.some((f) => f.path === x))
        c.addIssue({
          code: "custom",
          message: "Every executable must be covered by a pinned hash",
        });
  });
export const localManifestSchema = z.object({
  version: z.literal(1),
  model: entrySchema,
  modelId: z.string().min(1),
  engineVersion: z.string().min(1),
  platforms: z.record(z.string(), platformSchema),
});
export type LocalManifest = z.infer<typeof localManifestSchema>;
export type LocalSnapshot = {
  config: {
    baseUrl: string;
    model: string;
    timeoutSeconds: number;
    allowLoopbackHttp: boolean;
    storage: "session";
  };
  key: string;
};
export class LocalRuntime {
  private state: LocalState = {
    state: "checking",
    model: "Qwen2.5-1.5B-Instruct · Q4_K_M",
    engine: "llama.cpp CPU",
    detail: "正在检查随包模型与引擎",
    errorCode: "",
  };
  private guardian: ChildProcess | undefined;
  private nonce = "";
  private port = 0;
  private pending: Promise<LocalSnapshot> | undefined;
  private shuttingDown = false;
  private manifest: LocalManifest | undefined;
  enginePid: number | undefined;
  constructor(
    private readonly bundle: string,
    private readonly home: string,
    private readonly suppliedManifest?: LocalManifest,
    private readonly startupTimeoutMs = 60000,
  ) {}
  status(): LocalState {
    return { ...this.state };
  }
  private fail(code: string, detail: string) {
    this.state = { ...this.state, state: "error", errorCode: code, detail };
    return new AppError(code, detail);
  }
  async inspect(): Promise<void> {
    this.state = {
      ...this.state,
      state: "checking",
      detail: "正在校验随包模型与引擎，请稍候",
      errorCode: "",
    };
    try {
      this.manifest = localManifestSchema.parse(
        this.suppliedManifest ??
          JSON.parse(
            await fs.readFile(
              new URL(
                "../../../resources/local-model/manifest.json",
                import.meta.url,
              ),
              "utf8",
            ),
          ),
      );
      const platform =
        this.manifest.platforms[`${process.platform}-${process.arch}`];
      if (!platform)
        throw this.fail(
          "LOCAL_PLATFORM",
          "当前平台没有随包推理引擎，基础功能仍可使用。",
        );
      const root = await fs.realpath(this.bundle);
      for (const entry of [this.manifest.model, ...platform.files]) {
        const filename = path.resolve(root, entry.path);
        const stat = await fs.lstat(filename);
        if (
          !filename.startsWith(root + path.sep) ||
          !stat.isFile() ||
          stat.isSymbolicLink() ||
          (await fs.realpath(filename)) !== filename ||
          stat.size !== entry.bytes
        )
          throw this.fail(
            "LOCAL_CORRUPT",
            "本地模型或引擎大小异常，请从可信完整离线包修复安装；不会自动下载或转用在线服务。",
          );
        const hash = createHash("sha256");
        for await (const b of createReadStream(filename)) hash.update(b);
        if (hash.digest("hex") !== entry.sha256)
          throw this.fail(
            "LOCAL_CORRUPT",
            "本地模型或引擎校验失败，已拒绝执行。请修复安装，不会退回未校验模型。",
          );
      }
      this.state = {
        ...this.state,
        state: this.guardian ? "running" : "idle",
        model: this.manifest.modelId,
        engine: this.manifest.engineVersion,
        detail: this.guardian
          ? "本地 CPU 引擎运行中；数据不离开本机"
          : "本地模型与引擎已就绪，点击生成时自动启动，无需密钥或配置地址",
        errorCode: "",
      };
    } catch (e) {
      if (e instanceof AppError) throw e;
      throw this.fail(
        "LOCAL_MISSING",
        "完整离线模型或引擎未找到/无法读取。基础功能可用；请修复完整离线安装包，或主动选择在线模型。",
      );
    }
  }
  async ensure(signal: AbortSignal): Promise<LocalSnapshot> {
    if (this.pending) return this.pending;
    if (this.guardian && this.state.state === "running") return this.snapshot();
    this.pending = this.launch(signal).finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }
  private snapshot(): LocalSnapshot {
    return {
      config: {
        baseUrl: `http://127.0.0.1:${this.port}/v1`,
        model: "ontology-local-qwen2.5-1.5b",
        timeoutSeconds: 120,
        allowLoopbackHttp: true,
        storage: "session",
      },
      key: this.nonce,
    };
  }
  private async launch(signal: AbortSignal): Promise<LocalSnapshot> {
    try {
      await this.inspect();
      signal.throwIfAborted();
      const manifest = this.manifest;
      if (!manifest) throw new Error("manifest");
      const platform =
        manifest.platforms[`${process.platform}-${process.arch}`];
      if (!platform) throw new Error("platform");
      await fs.mkdir(this.home, { recursive: true, mode: 0o700 });
      const homeStat = await fs.lstat(this.home);
      if (!homeStat.isDirectory() || homeStat.isSymbolicLink())
        throw new Error("home");
      this.port = await new Promise<number>((resolve, reject) => {
        const server = createServer();
        server.once("error", reject);
        server.listen(0, "127.0.0.1", () => {
          const address = server.address();
          if (!address || typeof address === "string") {
            server.close();
            reject(new Error("port"));
            return;
          }
          const port = address.port;
          server.close(() => resolve(port));
        });
      });
      this.nonce = randomBytes(32).toString("hex");
      this.shuttingDown = false;
      this.state = {
        ...this.state,
        state: "starting",
        detail: "正在自动加载本地 CPU 模型，首次可能稍慢",
        errorCode: "",
      };
      const env: NodeJS.ProcessEnv = {
        PATH: "",
        HOME: this.home,
        TMP: this.home,
        TEMP: this.home,
        TMPDIR: this.home,
        ELECTRON_RUN_AS_NODE: "1",
        LANG: "C.UTF-8",
      };
      for (const k of ["SystemRoot", "WINDIR"])
        if (process.env[k]) env[k] = process.env[k];
      const guardian = fork(
        fileURLToPath(new URL("./local-guardian.cjs", import.meta.url)),
        [],
        {
          execPath: process.execPath,
          env,
          windowsHide: true,
          stdio: ["ignore", "ignore", "ignore", "ipc"],
        },
      );
      this.guardian = guardian;
      guardian.on("message", (m: unknown) => {
        const result = z
          .object({ kind: z.literal("spawned"), pid: z.number() })
          .safeParse(m);
        if (result.success) this.enginePid = result.data.pid;
      });
      guardian.once("error", () => {
        this.state = {
          ...this.state,
          state: "error",
          errorCode: "LOCAL_START_FAILED",
          detail: "本地引擎无法启动，请检查完整安装、权限或 CPU 兼容性。",
        };
      });
      guardian.once("exit", () => {
        if (this.guardian === guardian) {
          this.guardian = undefined;
          this.enginePid = undefined;
          this.nonce = "";
          if (!this.shuttingDown)
            this.fail(
              "LOCAL_EXITED",
              "本地推理进程意外退出。未切换云端；请重新检查并生成。",
            );
        }
      });
      let executable = platform.executable;
      if (platform.cpuProbe && platform.avx2Executable) {
        const probe = spawnSync(path.join(this.bundle, platform.cpuProbe), [], {
          encoding: "utf8",
          timeout: 2000,
          windowsHide: true,
          env,
          maxBuffer: 1024,
        });
        if (probe.status !== 0 || probe.error)
          throw this.fail(
            "LOCAL_CPU_PROBE",
            "无法检测本机CPU能力，请修复安装。",
          );
        if (probe.stdout.trim() === "avx2")
          executable = platform.avx2Executable;
      }
      guardian.send({
        kind: "launch",
        bundleRoot: this.bundle,
        executable: path.join(this.bundle, executable),
        model: path.join(this.bundle, manifest.model.path),
        home: this.home,
        port: this.port,
        nonce: this.nonce,
        threads: Math.min(4, availableParallelism()),
      });
      const deadline = Date.now() + this.startupTimeoutMs;
      while (Date.now() < deadline) {
        signal.throwIfAborted();
        if (this.guardian !== guardian || this.state.state === "error")
          throw this.fail(
            "LOCAL_START_FAILED",
            "内置引擎启动失败或提前退出。请检查完整安装和 CPU 兼容性，基础功能仍可用。",
          );
        try {
          const r = await fetch(`http://127.0.0.1:${this.port}/health`, {
            signal: AbortSignal.any([signal, AbortSignal.timeout(1000)]),
            redirect: "manual",
          });
          await r.body?.cancel();
          if (r.ok) {
            this.state = {
              ...this.state,
              state: "running",
              detail: "本地 CPU 推理已就绪；数据不离开本机",
              errorCode: "",
            };
            return this.snapshot();
          }
        } catch {}
        await delay(100, undefined, { signal });
      }
      throw this.fail(
        "LOCAL_START_TIMEOUT",
        "本地模型加载超过60秒，已停止启动。请检查内存、安装文件或稍后重试。",
      );
    } catch (e) {
      await this.stop();
      if (signal.aborted)
        throw new AppError("CANCELLED", "本地模型启动已取消。");
      if (e instanceof AppError) throw e;
      throw this.fail(
        "LOCAL_START_FAILED",
        "本地引擎启动失败。未调用外部模型，请检查权限和可用内存。",
      );
    }
  }
  async stop(): Promise<void> {
    this.shuttingDown = true;
    const child = this.guardian;
    if (child) {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          child.kill("SIGKILL");
          resolve();
        }, 1800);
        child.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
        if (child.connected) child.send({ kind: "stop" }, () => undefined);
        else child.kill("SIGTERM");
      });
    }
    this.guardian = undefined;
    this.enginePid = undefined;
    this.nonce = "";
    if (this.state.state !== "error")
      this.state = {
        ...this.state,
        state: "idle",
        detail: "引擎已停止；下次生成自动启动",
        errorCode: "",
      };
  }
}
