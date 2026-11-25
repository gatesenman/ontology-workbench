import type { DesktopAction } from "../core/desktop-actions.js";
import { resultSchema } from "../core/protocol.js";
import type { Bridge, Command, Result } from "../core/protocol.js";
declare global {
  interface Window {
    ontology?: Bridge & { onDesktopAction?: (listener: (action: DesktopAction) => void) => () => void };
  }
}
export const mode = window.ontology ? "desktop" : "preview";
export async function execute(command: Command): Promise<Result> {
  try {
    const raw: unknown = window.ontology
      ? await window.ontology.execute(command)
      : await fetch("/api/execute", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(command),
        }).then(async (response) => {
          if (!response.ok) throw new Error("Transport rejected");
          return response.json();
        });
    return resultSchema.parse(raw);
  } catch {
    return {
      ok: false,
      code: "CONNECTION_FAILED",
      message:
        "无法连接本地服务或返回格式无效。请保留未保存的编辑，确认服务仍在运行后重试。",
    };
  }
}
export async function encodeFile(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let index = 0; index < bytes.length; index += 32768)
    binary += String.fromCharCode(...bytes.subarray(index, index + 32768));
  return btoa(binary);
}
