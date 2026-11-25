import {declaredKeySchema} from "./mapping/state.js";
import type {MappingState} from "./mapping/state.js";
import { Worker } from "node:worker_threads";
import { z } from "zod";
import {
  AppError,
  MAX_FILE_BYTES,
  modelSchema,
  validateModel,
} from "./model.js";
import type { Model } from "./model.js";
const workerReply = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    model: modelSchema,
    warnings: z.array(z.string()),
    declaredKeys:z.array(declaredKeySchema).default([]),
  }),
  z.object({ ok: z.literal(false), code: z.string(), message: z.string() }),
]);
export async function importFile(
  filename: string,
  content: string,
): Promise<{ model: Model; warnings: string[]; source: "sqlite" | "native"; declaredKeys:MappingState["declaredKeys"] }> {
  if (
    filename.includes("/") ||
    filename.includes("\\") ||
    /[\x00-\x1f]/.test(filename)
  )
    throw new AppError(
      "INVALID_FILENAME",
      "文件名无效。只接受文件内容，不接受文件路径。",
    );
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(content) || content.length % 4 !== 0)
    throw new AppError("INVALID_ENCODING", "文件传输编码无效。");
  const bytes = Buffer.from(content, "base64");
  if (bytes.length > MAX_FILE_BYTES)
    throw new AppError("FILE_TOO_LARGE", "文件不能超过 20 MiB。");
  if (!bytes.length) throw new AppError("EMPTY_FILE", "文件为空。");
  const source = /\.(sqlite3?|db)$/i.test(filename)
    ? "sqlite"
    : /\.(ya?ml|json)$/i.test(filename)
      ? "native"
      : null;
  if (!source)
    throw new AppError(
      "UNSUPPORTED_FORMAT",
      "只支持 .sqlite、.sqlite3、.db 和原生模型 .yaml、.yml、.json。Ossie 转换尚未接通。",
    );
  const worker = new Worker(new URL("./import-worker.js", import.meta.url), {
    workerData: { bytes: new Uint8Array(bytes), filename, format: source },
    resourceLimits: { maxOldGenerationSizeMb: 192, stackSizeMb: 4 },
  });
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = () => {
      settled = true;
      clearTimeout(timer);
      void worker.terminate();
    };
    const timer = setTimeout(() => {
      if (!settled) {
        finish();
        reject(
          new AppError(
            "IMPORT_TIMEOUT",
            "文件解析超过 10 秒，已停止。请拆分数据库或检查文件。",
          ),
        );
      }
    }, 10_000);
    worker.once("message", (raw: unknown) => {
      if (settled) return;
      finish();
      try {
        const result = workerReply.parse(raw);
        if (!result.ok) reject(new AppError(result.code, result.message));
        else
          resolve({
            model: validateModel(result.model),
            warnings: result.warnings,
            source,
            declaredKeys:result.declaredKeys,
          });
      } catch {
        reject(
          new AppError("INVALID_FILE", "导入结果校验失败。现有项目未改变。"),
        );
      }
    });
    worker.once("error", () => {
      if (!settled) {
        finish();
        reject(
          new AppError(
            "IMPORT_FAILED",
            "文件解析进程失败。请减小文件或检查内容。",
          ),
        );
      }
    });
    worker.once("exit", () => {
      if (!settled) {
        finish();
        reject(new AppError("IMPORT_FAILED", "文件解析进程意外退出。"));
      }
    });
  });
}
