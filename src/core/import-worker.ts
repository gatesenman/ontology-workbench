import { parentPort, workerData } from "node:worker_threads";
import { z } from "zod";
import { importSqlite } from "./sqlite.js";
import { AppError } from "./model.js";
import { importNative } from "./interchange.js";
const input = z
  .object({
    bytes: z.instanceof(Uint8Array),
    filename: z.string(),
    format: z.enum(["sqlite", "native"]),
  })
  .parse(workerData);
try {
  const result =
    input.format === "sqlite"
      ? await importSqlite(
          input.bytes,
          input.filename.replace(/\.(sqlite3?|db)$/i, ""),
        )
      : {
          model: importNative(input.bytes),
          warnings: ["原生格式导入不会执行其中的 SQL，也不会调用模型服务。"],
        };
  parentPort?.postMessage({ ok: true, ...result });
} catch (error) {
  parentPort?.postMessage({
    ok: false,
    code: error instanceof AppError ? error.code : "INVALID_FILE",
    message:
      error instanceof AppError
        ? error.message
        : "文件无法读取或结构不受支持。源文件与现有项目未改变。",
  });
}
