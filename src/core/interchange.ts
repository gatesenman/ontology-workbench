import { parseDocument, stringify } from "yaml";
import { AppError, MAX_MODEL_BYTES, tablesOf, validateModel } from "./model.js";
import type { Model } from "./model.js";

export function importNative(bytes: Uint8Array): Model {
  if (bytes.byteLength > MAX_MODEL_BYTES)
    throw new AppError("FILE_TOO_LARGE", "模型文件不能超过 4 MiB。");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new AppError("ENCODING", "模型文件必须是 UTF-8 编码。");
  }
  try {
    const doc = parseDocument(text, { uniqueKeys: true, strict: true });
    if (doc.errors.length || doc.warnings.length)
      throw new AppError(
        "INVALID_YAML",
        "YAML 格式有误、包含未知标签或不支持的语法。",
      );
    const input: unknown = doc.toJS({ maxAliasCount: 0 });
    // Inspect depth before the recursive JSON sample-value validator.
    const stack = [{ value: input, depth: 0 }];
    let count = 0;
    while (stack.length) {
      const next = stack.pop();
      if (!next) break;
      if (next.depth > 30 || ++count > 250_000)
        throw new AppError("LIMIT", "文件层级或对象数量超过限制。");
      if (next.value !== null && typeof next.value === "object") {
        for (const [key, value] of Object.entries(next.value)) {
          if (["__proto__", "prototype", "constructor"].includes(key))
            throw new AppError("INVALID_KEY", "文件含不安全的对象键。");
          stack.push({ value, depth: next.depth + 1 });
        }
      }
    }
    return validateModel(input);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      "INVALID_YAML",
      "无法读取 YAML。请检查格式；不支持别名、可执行标签或 Ossie 文件。本版仅支持 Auto Ontology 原生格式。",
    );
  }
}
export function exportNative(model: Model): {
  text: string;
  excludedSampleValues: number;
} {
  const clean = structuredClone(model);
  let excludedSampleValues = 0;
  for (const table of tablesOf(clean))
    for (const column of table.columns) {
      excludedSampleValues += column.sample_values.length;
      column.sample_values = [];
    }
  const text = stringify(clean, {
    lineWidth: 100,
    aliasDuplicateObjects: false,
  });
  if (Buffer.byteLength(text) > MAX_MODEL_BYTES)
    throw new AppError(
      "EXPORT_LIMIT",
      "导出超过本版可重新导入的 4 MiB 限制。请拆分项目。",
    );
  return { text, excludedSampleValues };
}
