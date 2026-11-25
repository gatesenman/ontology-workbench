import { it, expect, afterEach } from "vitest";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import {
  LocalRuntime,
  localManifestSchema,
} from "../dist-node-v10/core/ai/local-runtime.js";
import { ManagedSettings } from "../dist-node-v10/core/ai/managed-settings.js";
const roots = [],
  runtimes = [];
afterEach(async () => {
  for (const r of runtimes.splice(0)) await r.stop();
  for (const r of roots.splice(0))
    await fs.rm(r, { recursive: true, force: true });
});
async function setup(script = "#!/bin/sh\nexit 9\n", timeout = 800) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ontology-local-unit-"));
  roots.push(root);
  await fs.writeFile(path.join(root, "model.gguf"), "UNIT_NOT_A_MODEL");
  await fs.writeFile(path.join(root, "engine"), script, { mode: 0o700 });
  const entry = async (p) => {
    const b = await fs.readFile(path.join(root, p));
    return {
      path: p,
      bytes: b.length,
      sha256: createHash("sha256").update(b).digest("hex"),
    };
  };
  const manifest = {
    version: 1,
    model: await entry("model.gguf"),
    modelId: "UNIT fixture - never real inference",
    engineVersion: "UNIT fixture",
    platforms: {
      [`${process.platform}-${process.arch}`]: {
        executable: "engine",
        files: [await entry("engine")],
      },
    },
  };
  const runtime = new LocalRuntime(
    root,
    path.join(root, "private"),
    manifest,
    timeout,
  );
  runtimes.push(runtime);
  return { root, manifest, runtime };
}
it("hash-valid bundle becomes idle without executing a process", async () => {
  const { runtime } = await setup();
  await runtime.inspect();
  expect(runtime.status().state).toBe("idle");
  expect(runtime.enginePid).toBeUndefined();
});
it("missing model diagnosed, no auto cloud fallback/download", async () => {
  const { root, runtime } = await setup();
  await fs.unlink(path.join(root, "model.gguf"));
  await expect(runtime.inspect()).rejects.toMatchObject({
    code: "LOCAL_MISSING",
  });
  expect(runtime.status().state).toBe("error");
});
it("same-size corrupt model rejected by SHA256", async () => {
  const { root, runtime } = await setup();
  const b = await fs.readFile(path.join(root, "model.gguf"));
  b[0] ^= 1;
  await fs.writeFile(path.join(root, "model.gguf"), b);
  await expect(runtime.inspect()).rejects.toMatchObject({
    code: "LOCAL_CORRUPT",
  });
  expect(runtime.enginePid).toBeUndefined();
});
it("changed engine rejected before launch", async () => {
  const { root, runtime } = await setup();
  await fs.appendFile(path.join(root, "engine"), "# changed");
  await expect(
    runtime.ensure(new AbortController().signal),
  ).rejects.toMatchObject({ code: "LOCAL_CORRUPT" });
});
it("unsupported platform diagnosed", async () => {
  const { manifest, runtime } = await setup();
  manifest.platforms = {};
  await expect(runtime.inspect()).rejects.toMatchObject({
    code: "LOCAL_PLATFORM",
  });
});
it("symlinked model refused", async () => {
  const { root, runtime } = await setup();
  await fs.rename(path.join(root, "model.gguf"), path.join(root, "outside"));
  await fs.symlink(path.join(root, "outside"), path.join(root, "model.gguf"));
  await expect(runtime.inspect()).rejects.toMatchObject({
    code: "LOCAL_CORRUPT",
  });
});
it("unhashed executable is not a valid manifest", async () => {
  const { manifest } = await setup();
  manifest.platforms[`${process.platform}-${process.arch}`].executable =
    "other";
  expect(localManifestSchema.safeParse(manifest).success).toBe(false);
});
it("traversing model path refused by manifest schema", async () => {
  const { manifest } = await setup();
  manifest.model.path = "../outside";
  expect(localManifestSchema.safeParse(manifest).success).toBe(false);
});
it("engine immediate exit produces recoverable start failure", async () => {
  const { runtime } = await setup();
  await expect(
    runtime.ensure(new AbortController().signal),
  ).rejects.toMatchObject({ code: "LOCAL_START_FAILED" });
  expect(runtime.enginePid).toBeUndefined();
  expect(runtime.status().state).toBe("error");
});
// POSIX /bin/sh fixture; not runnable as a Windows executable (covered on Linux CI).
it.skipIf(process.platform === "win32")("hung engine startup times out, stops owned child, then allows recheck", async () => {
  const { runtime } = await setup("#!/bin/sh\nexec /bin/sleep 10\n", 250);
  await expect(
    runtime.ensure(new AbortController().signal),
  ).rejects.toMatchObject({ code: "LOCAL_START_TIMEOUT" });
  expect(runtime.enginePid).toBeUndefined();
  await runtime.inspect();
  expect(runtime.status().state).toBe("idle");
});
// POSIX /bin/sh fixture; not runnable as a Windows executable (covered on Linux CI).
it.skipIf(process.platform === "win32")("cancel during startup frees process and returns cancellable state", async () => {
  const { runtime } = await setup("#!/bin/sh\nexec /bin/sleep 10\n", 5000);
  const c = new AbortController();
  const waiting = runtime.ensure(c.signal);
  setTimeout(() => c.abort(), 150);
  await expect(waiting).rejects.toMatchObject({ code: "CANCELLED" });
  expect(runtime.enginePid).toBeUndefined();
  expect(runtime.status().state).toBe("idle");
});
it("fresh provider defaults local even when model missing and cloud is unconfigured", async () => {
  const { root } = await setup();
  const s = new ManagedSettings(
    path.join(root, "settings"),
    path.join(root, "absent-bundle"),
  );
  await s.init();
  expect(s.status().mode).toBe("local");
  expect(s.status().ready).toBe(false);
  expect(s.status().local.errorCode).toBe("LOCAL_MISSING");
  await expect(
    s.set(
      {
        baseUrl: "https://example.invalid/v1",
        model: "x",
        timeoutSeconds: 10,
        storage: "session",
        allowLoopbackHttp: false,
      },
      "NOT_A_KEY",
    ),
  ).rejects.toMatchObject({ code: "LOCAL_CONFIG" });
  await s.shutdown();
});
it("online route only persists explicit choice; corrupt selection safely defaults local", async () => {
  const { root } = await setup();
  const settings = path.join(root, "settings");
  const a = new ManagedSettings(settings, root);
  await a.init();
  await a.chooseMode("online");
  const b = new ManagedSettings(settings, root);
  await b.init();
  expect(b.status().mode).toBe("online");
  await fs.writeFile(path.join(settings, "provider-choice.json"), "broken");
  const c = new ManagedSettings(settings, root);
  await c.init();
  expect(c.status().mode).toBe("local");
  await Promise.all([a.shutdown(), b.shutdown(), c.shutdown()]);
});

it("local structured decoder fixes IDs and order, not business text",async()=>{const{localResponseFormat}=await import("../dist-node-v10/core/ai/provider.js");const format=localResponseFormat({columns:[{column_id:"a"},{column_id:"b"}]});const attrs=format.json_schema.schema.properties.terms.items.properties.attributes;expect(attrs.prefixItems.map(a=>a.properties.source_column.const)).toEqual(["a","b"]);expect(attrs.maxItems).toBe(2);expect(attrs.prefixItems[0].properties.display_name.const).toBeUndefined();});
it('metadata-only local mode explicitly refuses business background even without ready model',async()=>{const {root}=await setup();const{createRuntime}=await import('../dist-node-v10/core/bootstrap.js');const{tablesOf}=await import('../dist-node-v10/core/model.js');const app=await createRuntime(path.join(root,'scope-test'),{version:'0.4.0-dev.2',localBundleDirectory:path.join(root,'missing-assets')});try{const p=(await app.service.execute({kind:'demo'})).value.project;const r=await app.service.execute({kind:'ai.plan',projectId:p.id,revision:p.revision,tableIds:[tablesOf(p.model)[0].id],instructions:'Do not silently treat background as entity'});expect(r.ok).toBe(false);expect(r.code).toBe('LOCAL_CONTEXT');}finally{await app.shutdown();}});
