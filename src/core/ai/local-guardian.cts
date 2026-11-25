// The IPC disconnect kills our inference child even if the desktop main process crashes.
import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import path from "node:path";
import { z } from "zod";
const launch = z
  .object({
    kind: z.literal("launch"),
    bundleRoot: z.string(),
    executable: z.string(),
    model: z.string(),
    home: z.string(),
    port: z.number().int().min(1024).max(65535),
    nonce: z.string().regex(/^[a-f0-9]{64}$/),
    threads: z.number().int().min(1).max(4),
  })
  .strict();
let engine: ChildProcess | undefined;
const stop = () => {
  engine?.kill("SIGTERM");
  const timeout = setTimeout(() => {
    engine?.kill("SIGKILL");
    process.exit(0);
  }, 1000);
  timeout.unref();
  if (!engine) process.exit(0);
};
process.on("disconnect", stop);
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
process.on("exit", () => {
  engine?.kill("SIGKILL");
});
process.on("message", (input: unknown) => {
  if (
    input &&
    typeof input === "object" &&
    "kind" in input &&
    input.kind === "stop"
  ) {
    stop();
    return;
  }
  if (engine) return;
  const parsed = launch.safeParse(input);
  if (!parsed.success) {
    process.exit(2);
    return;
  }
  const c = parsed.data;
  for (const p of [c.executable, c.model])
    if (!path.resolve(p).startsWith(path.resolve(c.bundleRoot) + path.sep)) {
      process.exit(2);
      return;
    }
  const env: NodeJS.ProcessEnv = {
    PATH: path.dirname(c.executable),
    HOME: c.home,
    TMPDIR: c.home,
    TMP: c.home,
    TEMP: c.home,
    LANG: "C.UTF-8",
    LLAMA_API_KEY: c.nonce,
  };
  // Only OS locations, never user/account keys, proxy settings, LLAMA_ARG_* or model hub credentials.
  for (const key of ["SystemRoot", "WINDIR"])
    if (process.env[key]) env[key] = process.env[key];
  engine = spawn(
    c.executable,
    [
      "-m",
      c.model,
      "--alias",
      "ontology-local-qwen2.5-1.5b",
      "--host",
      "127.0.0.1",
      "--port",
      String(c.port),
      "-ngl",
      "0",
      "-t",
      String(c.threads),
      "-tb",
      String(c.threads),
      "-c",
      "8192",
      "-np",
      "1",
      "-b",
      "512",
      "-ub",
      "256",
      "--offline",
      "--no-ui",
      "--no-agent",
      "--no-ui-mcp-proxy",
      "--no-slots",
      "--cors-origins",
      "localhost",
      "--log-disable",
    ],
    {
      cwd: path.dirname(c.executable),
      env,
      windowsHide: true,
      shell: false,
      stdio: "ignore",
    },
  );
  engine.once("spawn", () =>
    process.send?.({ kind: "spawned", pid: engine?.pid }),
  );
  engine.once("error", () => process.exit(3));
  engine.once("exit", (code) => {
    process.send?.({ kind: "engine-exit", code });
    process.exit(code === 0 ? 0 : 4);
  });
});
