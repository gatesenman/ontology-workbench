import { afterEach, describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { ApplicationHealth } from "../dist-node-v10/core/health.js";
import { createRuntime } from "../dist-node-v10/core/bootstrap.js";
const roots = [],
  runtimes = [];
afterEach(async () => {
  for (const r of runtimes.splice(0)) await r.shutdown();
  for (const root of roots.splice(0))
    await fs.rm(root, { recursive: true, force: true });
});
async function temp() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ontology-health-"));
  roots.push(root);
  return root;
}
async function runtime(root, version = "0.2.0-dev.1") {
  const r = await createRuntime(root, { version });
  runtimes.push(r);
  return r;
}
async function value(service, cmd) {
  const r = await service.execute(cmd);
  expect(r.ok, r.message).toBe(true);
  return r.value;
}
describe("installation-is-self-contained startup boundary", () => {
  it("automatically initializes and verifies the actual WASM/isolated-worker path", async () => {
    const root = await temp(),
      r = await runtime(root);
    const result = await value(r.service, { kind: "app.health" });
    expect(result.report.status).toBe("ready");
    expect(result.report.firstRun).toBe(true);
    expect(
      result.report.checks.find((c) => c.id === "embedded-engine").state,
    ).toBe("pass");
    expect(
      JSON.parse(await fs.readFile(path.join(root, "app-state.json"), "utf8")),
    ).toEqual({ format: 1, lastRunVersion: "0.2.0-dev.1" });
    const made = await value(r.service, {
      kind: "create",
      name: "安装后无需配置",
    });
    expect((await r.store.open(made.project.id)).name).toBe("安装后无需配置");
    expect(
      (await value(r.service, { kind: "ai.config.get" })).status.ready,
    ).toBe(false);
  });
  it("redacted diagnostics contain no paths, model configuration or project content", async () => {
    const root = await temp(),
      r = await runtime(root);
    await value(r.service, { kind: "demo" });
    const text = JSON.stringify(await value(r.service, { kind: "app.health" }));
    for (const forbidden of [
      root,
      "apiKey",
      "Bearer",
      "customers",
      "integrate.api.nvidia.com",
    ])
      expect(text).not.toContain(forbidden);
  });
  it("reopen is not reported as first run", async () => {
    const root = await temp();
    const a = new ApplicationHealth(root, "0.2.0-dev.1");
    expect((await a.run()).firstRun).toBe(true);
    const b = new ApplicationHealth(root, "0.2.0-dev.1");
    expect((await b.run()).firstRun).toBe(false);
  });
  it("recognizes an upgrade without changing or deleting existing projects", async () => {
    const root = await temp(),
      old = await runtime(root, "0.1.0-dev.1");
    const p = (await value(old.service, { kind: "demo" })).project;
    await old.shutdown();
    const updated = await runtime(root);
    expect(updated.health.current().upgradeFrom).toBe("0.1.0-dev.1");
    expect(await updated.store.open(p.id)).toEqual(p);
    expect((await updated.store.list()).projects).toHaveLength(1);
  });
  it("unknown newer storage format blocks writes but keeps readable exports and original state", async () => {
    const root = await temp(),
      old = await runtime(root);
    const p = (await value(old.service, { kind: "demo" })).project;
    await old.shutdown();
    const newer = JSON.stringify({ format: 99, lastRunVersion: "99.0.0" });
    await fs.writeFile(path.join(root, "app-state.json"), newer);
    const r = await runtime(root);
    expect(r.health.current().status).toBe("blocked");
    expect(
      (await r.service.execute({ kind: "create", name: "不应创建" })).code,
    ).toBe("STARTUP_BLOCKED");
    expect(
      (await value(r.service, { kind: "export", id: p.id })).text,
    ).toContain("customers");
    expect(await fs.readFile(path.join(root, "app-state.json"), "utf8")).toBe(
      newer,
    );
  });
  it("corrupted version state is not silently reset", async () => {
    const root = await temp();
    await fs.writeFile(path.join(root, "app-state.json"), "{broken");
    const r = await runtime(root);
    expect(r.health.current().status).toBe("blocked");
    expect(await fs.readFile(path.join(root, "app-state.json"), "utf8")).toBe(
      "{broken",
    );
  });
  it("unsafe project symlink does not redirect initialization writes", async () => {
    const root = await temp(),
      outside = await temp();
    await fs.symlink(outside, path.join(root, "projects"), "dir");
    const health = new ApplicationHealth(root, "0.2.0-dev.1");
    expect((await health.run()).status).toBe("blocked");
    expect(await fs.readdir(outside)).toEqual([]);
  });
  it("an invalid root is surfaced as diagnostics rather than requiring a terminal", async () => {
    const root = await temp(),
      file = path.join(root, "not-directory");
    await fs.writeFile(file, "unchanged");
    const r = await runtime(file);
    expect((await value(r.service, { kind: "app.health" })).report.status).toBe(
      "blocked",
    );
    expect(
      (await r.service.execute({ kind: "create", name: "blocked" })).code,
    ).toBe("STARTUP_BLOCKED");
    expect(await fs.readFile(file, "utf8")).toBe("unchanged");
  });
  it("rechecking is offline and repeats real resource checks", async () => {
    const root = await temp(),
      r = await runtime(root);
    const original = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      throw new Error("No network allowed");
    };
    try {
      const report = (await value(r.service, { kind: "app.health.refresh" }))
        .report;
      expect(report.status).toBe("ready");
      expect(report.firstRun).toBe(false);
      expect(calls).toBe(0);
    } finally {
      globalThis.fetch = original;
    }
  });
});
