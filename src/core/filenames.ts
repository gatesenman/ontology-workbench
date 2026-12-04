/** Shared, conservative file-name rules for imports and downloads (Windows-safe). */

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;
const UNSAFE = /[<>:"/\\|?*\u0000-\u001f]/g;

/** Last path segment of a user-supplied name, whether POSIX or Windows. */
export function importBasename(filename: string): string {
  return filename.replace(/^.*[/\\]/, "").trim().replace(/[.\s]+$/g, "");
}

export function isOwprojectName(filename: string): boolean {
  const base = importBasename(filename);
  return base.length > 0 && base.length <= 256 && !base.includes("\0") && /\.owproject$/i.test(base);
}

/**
 * Build a download name from a project title plus a unique fallback stem.
 * Never returns path separators or reserved Windows device names.
 */
export function safeDownloadName(title: string, fallbackStem: string, extension: string): string {
  const ext = extension.replace(/^\./, "").replace(UNSAFE, "").trim();
  let stem = title
    .normalize("NFKC")
    .replace(UNSAFE, "_")
    .replace(/\.+$/g, "")
    .replace(/\s+$/g, "")
    .slice(0, 60);
  if (!stem || WINDOWS_RESERVED.test(stem) || /^\.+$/.test(stem)) {
    stem = fallbackStem;
  }
  let safeFallback = fallbackStem.replace(UNSAFE, "_") || "ontology";
  if (WINDOWS_RESERVED.test(safeFallback) || /^\.+$/.test(safeFallback)) safeFallback = "ontology";
  if (!stem || WINDOWS_RESERVED.test(stem) || /^\.+$/.test(stem)) stem = safeFallback;
  if (!ext) return stem;
  return `${stem}.${ext}`;
}

export function describeImportFailure(code: string): string | undefined {
  const hints: Record<string, string> = {
    UNSUPPORTED_FORMAT:
      "请选择 .sqlite、.sqlite3、.db，或原生模型 .yaml / .yml / .json，或本软件导出的 .owproject 备份。",
    ENCODING: "请将文件另存为 UTF-8 后再导入。带 BOM 以外的编码无法读取。",
    INVALID_YAML: "请确认文件是 Auto Ontology 原生 YAML，而不是 Ossie 或其他导出格式。",
    FILE_TOO_LARGE: "请拆分模型或去掉不必要的内容后再导入。",
    IMPORT_TIMEOUT: "可先导出较小的结构，或在来源库中只保留需要的表。",
    IMPORT_FAILED: "请确认文件没有损坏，并有足够的磁盘空间与内存。",
    INVALID_FILE: "现有项目未被改动。请换一份完整文件再试。",
    EMPTY_FILE: "请选择一份非空的模型、数据库或 .owproject 备份。",
    INVALID_FILENAME: "请通过软件的“导入”对话框选择文件，不要粘贴完整路径。",
    INVALID_ENCODING: "文件在传输过程中损坏。请重新选择原文件再导入。",
    LIMIT: "请减少文件中的对象数量或层级后再导入。",
  };
  return hints[code];
}
