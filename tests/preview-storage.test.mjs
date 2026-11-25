import { it, expect } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createPreviewRuntime } from "../dist-node-v10/preview/runtime.js";
import { startPreview } from "../dist-node-v10/preview/server.js";

it("acceptance seeding and live preview share the same store, while restore preserves original bytes", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "ontology-preview-layout-"));
  let runtime, preview;
  try {
    runtime = await createPreviewRuntime(directory, { version: "test" });
    const created = await runtime.service.execute({ kind: "demo" });
    expect(created.ok).toBe(true);
    const original = created.value.project;
    const originalPath = path.join(directory, `${original.id}.json`);
    const before = await fs.readFile(originalPath);
    const backup = await runtime.service.execute({ kind: "project.backup", id: original.id });
    expect(backup.ok).toBe(true);
    await runtime.shutdown(); runtime = undefined;
    preview = await startPreview({ dataDirectory: directory, staticDirectory: path.resolve("dist-v10"), port: 0 });
    const page = await fetch(preview.url);
    const cookie = page.headers.get("set-cookie").split(";")[0];
    const send = async (command) => (await fetch(`${preview.url}/api/execute`, {
      method: "POST", headers: { Origin: preview.url, Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify(command),
    })).json();
    const list = await send({ kind: "list" });
    expect(list.ok).toBe(true);
    expect(list.value.projects.map((p) => p.id)).toContain(original.id);
    const restored = await send({ kind: "import", name: "Synthetic restore", filename: "synthetic.owproject", content: Buffer.from(backup.value.text).toString("base64") });
    expect(restored.ok).toBe(true);
    expect(restored.value.project.id).not.toBe(original.id);
    expect(restored.value.project.model).toEqual(original.model);
    expect(await fs.readFile(originalPath)).toEqual(before);
    expect((await send({ kind: "open", id: original.id })).value.project).toEqual(original);
    expect((await send({ kind: "list" })).value.projects).toHaveLength(2);
    expect((await fs.readdir(directory)).includes("projects")).toBe(false);
  } finally {
    await preview?.close();
    await runtime?.shutdown();
    await fs.rm(directory, { recursive: true, force: true });
  }
});
