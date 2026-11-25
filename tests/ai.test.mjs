import { afterEach, describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import {
  randomUUID,
  randomBytes,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import { ProjectStore } from "../dist-node-v10/core/store.js";
import { DesktopService } from "../dist-node-v10/core/service.js";
import {
  ModelSettings,
  endpointFor,
} from "../dist-node-v10/core/ai/settings.js";
import { GenerationEngine } from "../dist-node-v10/core/ai/engine.js";
import { parseProposal } from "../dist-node-v10/core/ai/provider.js";
import { demoModel } from "../dist-node-v10/core/demo.js";
import { tablesOf, validateModel } from "../dist-node-v10/core/model.js";
import { importNative } from "../dist-node-v10/core/interchange.js";

// Synthetic localhost protocol fixtures ONLY. No live provider/model is invoked.
const TOKEN = "SYNTHETIC_NOT_A_REAL_API_KEY_7b081c";
const roots = [];
const engines = [];
const servers = [];
afterEach(async () => {
  for (const engine of engines.splice(0)) await engine.shutdown();
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  for (const root of roots.splice(0))
    await fs.rm(root, { recursive: true, force: true });
});
async function temporary() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "ontology-ai-test-"));
  roots.push(root);
  return root;
}
async function unwrap(service, command) {
  const r = await service.execute(command);
  if (!r.ok) throw new Error(`${r.code}: ${r.message}`);
  return r.value;
}
async function waitFor(service, id, ms = 5000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const { job } = await unwrap(service, { kind: "ai.job.get", id });
    if (!["queued", "running", "cancelling"].includes(job.status)) return job;
    await new Promise((r) => setTimeout(r, 15));
  }
  throw new Error("fixture job did not finish");
}
async function fixture(mode = "ok") {
  const state = { mode, calls: [], entered: null };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const part of req) chunks.push(part);
    const body = JSON.parse(Buffer.concat(chunks).toString());
    state.calls.push({ url: req.url, auth: req.headers.authorization, body });
    state.entered?.();
    if (state.mode === "slow") return;
    if (state.mode === "drop") {
      req.socket.destroy();
      return;
    }
    if (["auth", "quota", "rate", "server"].includes(state.mode)) {
      res.writeHead(
        { auth: 401, quota: 402, rate: 429, server: 503 }[state.mode],
      );
      res.end(JSON.stringify({ error: TOKEN }));
      return;
    }
    if (state.mode === "redirect") {
      res.writeHead(307, {
        Location: "https://must-not-be-contacted.invalid/",
      });
      res.end();
      return;
    }
    if (state.mode === "oversize") {
      res.writeHead(200, { "Content-Length": 3 * 1024 * 1024 });
      res.end();
      return;
    }
    if (state.mode === "streamoversize") {
      res.writeHead(200);
      res.end("x".repeat(2 * 1024 * 1024 + 1));
      return;
    }
    if (state.mode === "malformed") {
      res.end("not JSON " + TOKEN);
      return;
    }
    const table = JSON.parse(body.messages[1].content).table;
    const proposal = {
      terms: [
        {
          name: "协议合成术语",
          description: "仅验证 HTTP 协议，不是真实模型推理",
          attributes: table.columns.map((c) => ({
            source_column: c.column_id,
            display_name: c.name,
            description: "合成说明",
          })),
        },
      ],
    };
    if (state.mode === "badcolumn")
      proposal.terms[0].attributes[0].source_column = "invented-column";
    if (state.mode === "omit") proposal.terms[0].attributes.pop();
    if (state.mode === "extra") proposal.terms[0].sql = "DROP TABLE synthetic";
    if (state.mode === "echo") proposal.terms[0].description = TOKEN;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        choices: [
          {
            finish_reason: state.mode === "truncated" ? "length" : "stop",
            message: { content: JSON.stringify(proposal) },
          },
        ],
      }),
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  servers.push(server);
  return { state, url: `http://127.0.0.1:${server.address().port}/v1` };
}
async function setup(mode = "ok", configure = true, protector) {
  const root = await temporary();
  const remote = await fixture(mode);
  const store = new ProjectStore(path.join(root, "projects"));
  await store.init();
  const model = demoModel();
  const table = tablesOf(model)[0];
  table.description = "PRIVATE_TABLE_COMMENT_SENTINEL";
  table.columns[0].description = "PRIVATE_COLUMN_COMMENT_SENTINEL";
  table.columns[0].sample_values = ["PRIVATE_ROW_SENTINEL"];
  model.semantic_layer.terms[0].description = "PRIVATE_EXISTING_TERM_SENTINEL";
  const project = await store.create({
    name: "AI协议合成源",
    source: "demo",
    sourceName: "PRIVATE_FILE_PATH_SENTINEL",
    warnings: [],
    model,
  });
  const settings = new ModelSettings(path.join(root, "settings"), protector);
  const engine = new GenerationEngine(path.join(root, "jobs"), store, settings);
  await engine.init();
  engines.push(engine);
  const service = new DesktopService(store, engine);
  const config = {
    baseUrl: remote.url,
    model: "synthetic-protocol-model",
    timeoutSeconds: 5,
    allowLoopbackHttp: true,
    storage: "session",
  };
  if (configure)
    await unwrap(service, { kind: "ai.config.set", config, apiKey: TOKEN });
  return { root, store, settings, engine, service, project, config, ...remote };
}
async function planFor(ctx, extra = {}) {
  return (
    await unwrap(ctx.service, {
      kind: "ai.plan",
      projectId: ctx.project.id,
      revision: ctx.project.revision,
      tableIds: tablesOf(ctx.project.model).map((t) => t.id),
      instructions: "合成测试业务，不包含真实数据。",
      ...extra,
    })
  ).plan;
}
async function runFixture(mode) {
  const ctx = await setup(mode);
  const plan = await planFor(ctx);
  const { job } = await unwrap(ctx.service, {
    kind: "ai.start",
    planId: plan.id,
    consent: true,
  });
  return { ...ctx, job: await waitFor(ctx.service, job.id) };
}

describe("partial configuration stays offline", () => {
  it("a key without model ID is not ready and cannot create a sending plan", async () => {
    const c = await setup();
    const r = await unwrap(c.service, {
      kind: "ai.config.set",
      config: { ...c.config, model: "" },
    });
    expect(r.status.hasKey).toBe(true);
    expect(r.status.ready).toBe(false);
    const preview = await planFor(c);
    expect(preview.readiness).toBe("offline");
    expect(JSON.parse(preview.requests[0].body)).not.toHaveProperty("model");
    expect(c.state.calls).toHaveLength(0);
  });
});

describe("explicit consent and metadata boundary", () => {
  it("unconfigured state is valid and performs zero network requests", async () => {
    const c = await setup("ok", false);
    const status = await unwrap(c.service, { kind: "ai.config.get" });
    expect(status.status.hasKey).toBe(false);
    expect(status.status.keyState).toBe("unconfigured");
    const r = await c.service.execute({
      kind: "ai.plan",
      projectId: c.project.id,
      revision: c.project.revision,
      tableIds: [tablesOf(c.project.model)[0].id],
      instructions: "",
    });
    expect(r.ok).toBe(true);
    expect(r.value.plan.readiness).toBe("offline");
    expect(r.value.plan.endpoint).toBe("");
    expect(r.value.plan.blockingReasons).toHaveLength(3);
    expect(c.state.calls).toHaveLength(0);
  });
  it("config and full request preview are offline, exclude rows, comments, paths and existing semantics", async () => {
    const c = await setup();
    const p = await planFor(c);
    const body = JSON.stringify(p);
    for (const value of [
      TOKEN,
      "PRIVATE_ROW_SENTINEL",
      "PRIVATE_TABLE_COMMENT_SENTINEL",
      "PRIVATE_COLUMN_COMMENT_SENTINEL",
      "PRIVATE_EXISTING_TERM_SENTINEL",
      "PRIVATE_FILE_PATH_SENTINEL",
    ])
      expect(body).not.toContain(value);
    expect(p.requests).toHaveLength(2);
    expect(p.payloadSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(c.state.calls).toHaveLength(0);
    expect(p.requests[0].body).toContain("source_column");
  });
  it("refuses missing/false consent at command boundary", async () => {
    const c = await setup();
    const p = await planFor(c);
    for (const consent of [false, undefined]) {
      const r = await c.service.execute({
        kind: "ai.start",
        planId: p.id,
        consent,
      });
      expect(r.code).toBe("INVALID_INPUT");
    }
    expect(c.state.calls).toHaveLength(0);
  });
  it("expired consent is rejected without any remote call", async () => {
    const c = await setup();
    const p = await planFor(c);
    const original = Date.now;
    try {
      Date.now = () => original() + 6 * 60 * 1000;
      const r = await c.service.execute({
        kind: "ai.start",
        planId: p.id,
        consent: true,
      });
      expect(r.code).toBe("CONSENT_EXPIRED");
      expect(c.state.calls).toHaveLength(0);
    } finally {
      Date.now = original;
    }
  });
  it("a plan is one-use even after successful generation", async () => {
    const c = await setup();
    const p = await planFor(c);
    const { job } = await unwrap(c.service, {
      kind: "ai.start",
      planId: p.id,
      consent: true,
    });
    await waitFor(c.service, job.id);
    const again = await c.service.execute({
      kind: "ai.start",
      planId: p.id,
      consent: true,
    });
    expect(again.code).toBe("CONSENT_EXPIRED");
    expect(c.state.calls).toHaveLength(2);
  });
  it("changing config invalidates already previewed consent", async () => {
    const c = await setup();
    const p = await planFor(c);
    await unwrap(c.service, {
      kind: "ai.config.set",
      config: { ...c.config, model: "other-model" },
    });
    const r = await c.service.execute({
      kind: "ai.start",
      planId: p.id,
      consent: true,
    });
    expect(r.code).toBe("CONSENT_STALE");
    expect(c.state.calls).toHaveLength(0);
  });
  it("editing the project invalidates previewed consent", async () => {
    const c = await setup();
    const p = await planFor(c);
    await c.store.update(c.project.id, c.project.revision, (v) => ({
      ...v,
      name: "已修改",
    }));
    const r = await c.service.execute({
      kind: "ai.start",
      planId: p.id,
      consent: true,
    });
    expect(r.code).toBe("CONSENT_STALE");
    expect(c.state.calls).toHaveLength(0);
  });
  it("rejects stale revisions, unknown/duplicate/empty table selections", async () => {
    const c = await setup();
    for (const extra of [
      { revision: 99 },
      { tableIds: ["not-a-table"] },
      { tableIds: [] },
      {
        tableIds: [
          tablesOf(c.project.model)[0].id,
          tablesOf(c.project.model)[0].id,
        ],
      },
    ])
      await expect(planFor(c, extra)).rejects.toThrow();
    expect(c.state.calls).toHaveLength(0);
  });
  it("unselected table names are not sent via foreign-key context", async () => {
    const c = await setup();
    const tables = tablesOf(c.project.model);
    const p = await planFor(c, { tableIds: [tables[0].id] });
    const input = JSON.parse(
      JSON.parse(p.requests[0].body).messages[1].content,
    );
    expect(input.table.foreign_keys).toEqual([]);
    expect(input.table.name).toBe(tables[0].name);
    expect(input.table.columns).toHaveLength(tables[0].columns.length);
  });
});

describe("real HTTP protocol using synthetic localhost fixtures", () => {
  it("produces a separate editable, reopenable native-compatible draft without editing source", async () => {
    const c = await runFixture("ok");
    expect(c.job.status).toBe("succeeded");
    expect(c.state.calls).toHaveLength(2);
    for (const call of c.state.calls) {
      expect(call.url).toBe("/v1/chat/completions");
      expect(call.auth).toBe(`Bearer ${TOKEN}`);
      expect(call.body.response_format).toEqual({ type: "json_object" });
      expect(call.body.stream).toBe(false);
    }
    const draft = await c.store.open(c.job.resultProjectId);
    expect(draft.source).toBe("ai");
    expect(draft.reviewedTermIds).toEqual([]);
    validateModel(draft.model);
    expect(draft.id).not.toBe(c.project.id);
    expect(await c.store.open(c.project.id)).toEqual(c.project);
    expect(
      tablesOf(draft.model).every((t) =>
        t.columns.every((a) => a.sample_values.length === 0),
      ),
    ).toBe(true);
    const term = draft.model.semantic_layer.terms[0];
    const saved = await unwrap(c.service, {
      kind: "edit",
      id: draft.id,
      revision: draft.revision,
      termId: term.id,
      name: "人工审核名称",
      description: "人工校正",
      attributes: term.columns_attributes.map((a) => ({
        id: a.id,
        name: a.name,
        description: a.description,
      })),
      reviewed: true,
    });
    const reopened = await new ProjectStore(path.join(c.root, "projects")).open(
      draft.id,
    );
    expect(reopened).toEqual(saved.project);
    expect(reopened.reviewedTermIds).toContain(term.id);
    const exp = await unwrap(c.service, { kind: "export", id: draft.id });
    const reimport = importNative(Buffer.from(exp.text), "roundtrip.yaml");
    expect(reimport).toEqual(reopened.model);
    const history = JSON.stringify(
      await unwrap(c.service, { kind: "ai.jobs" }),
    );
    expect(history).not.toContain(TOKEN);
    expect(history).not.toContain("PRIVATE_ROW_SENTINEL");
  });
  it.each([
    ["auth", "MODEL_AUTH"],
    ["quota", "MODEL_PAYMENT"],
    ["rate", "MODEL_RATE_LIMIT"],
    ["server", "MODEL_HTTP"],
    ["redirect", "MODEL_REDIRECT"],
    ["malformed", "MODEL_OUTPUT"],
    ["truncated", "MODEL_TRUNCATED"],
    ["badcolumn", "MODEL_REFERENCE"],
    ["omit", "MODEL_REFERENCE"],
    ["extra", "MODEL_OUTPUT"],
    ["oversize", "MODEL_RESPONSE_LIMIT"],
    ["streamoversize", "MODEL_RESPONSE_LIMIT"],
    ["drop", "MODEL_NETWORK"],
    ["echo", "MODEL_SECRET_ECHO"],
  ])(
    "%s fails truthfully with %s, no fallback or retry",
    async (mode, code) => {
      const c = await runFixture(mode);
      expect(c.job.status).toBe("failed");
      expect(c.job.errorCode).toBe(code);
      expect(c.state.calls).toHaveLength(1);
      expect((await c.store.list()).projects).toHaveLength(1);
      expect(JSON.stringify(c.job)).not.toContain(TOKEN);
      expect(await c.store.open(c.project.id)).toEqual(c.project);
    },
  );
  it("timeout is finite and does not automatically retry", async () => {
    const c = await setup("slow");
    const p = await planFor(c);
    const { job } = await unwrap(c.service, {
      kind: "ai.start",
      planId: p.id,
      consent: true,
    });
    const finished = await waitFor(c.service, job.id, 7000);
    expect(finished.status).toBe("failed");
    expect(finished.errorCode).toBe("MODEL_TIMEOUT");
    expect(c.state.calls).toHaveLength(1);
  }, 10000);
  it("cancellation aborts waiting and allows a fresh consented retry", async () => {
    const c = await setup("slow");
    const entered = new Promise((resolve) => {
      c.state.entered = resolve;
    });
    const p = await planFor(c);
    const { job } = await unwrap(c.service, {
      kind: "ai.start",
      planId: p.id,
      consent: true,
    });
    await entered;
    await unwrap(c.service, { kind: "ai.cancel", id: job.id });
    expect((await waitFor(c.service, job.id)).status).toBe("cancelled");
    expect((await c.store.list()).projects).toHaveLength(1);
    c.state.mode = "ok";
    const retry = await planFor(c);
    const started = await unwrap(c.service, {
      kind: "ai.start",
      planId: retry.id,
      consent: true,
    });
    expect((await waitFor(c.service, started.job.id)).status).toBe("succeeded");
  });
  it("blocks parallel jobs and config mutation during inference", async () => {
    const c = await setup("slow");
    const p = await planFor(c);
    const q = await planFor(c);
    const { job } = await unwrap(c.service, {
      kind: "ai.start",
      planId: p.id,
      consent: true,
    });
    expect(
      (
        await c.service.execute({
          kind: "ai.start",
          planId: q.id,
          consent: true,
        })
      ).code,
    ).toBe("MODEL_BUSY");
    expect(
      (await c.service.execute({ kind: "ai.config.set", config: c.config }))
        .code,
    ).toBe("MODEL_BUSY");
    await unwrap(c.service, { kind: "ai.cancel", id: job.id });
    await waitFor(c.service, job.id);
  });
});

describe("secrets, durable errors and restart", () => {
  it.each([
    "http://example.com/v1",
    "https://user:password@example.com/v1",
    "https://example.com/v1?api_key=secret",
    "https://example.com/v1#token",
    "file:///tmp/model",
  ])("rejects endpoint %s without network", async (baseUrl) => {
    const c = await setup();
    const r = await c.service.execute({
      kind: "ai.config.set",
      config: { ...c.config, baseUrl },
    });
    expect(r.code).toBe("ENDPOINT");
    expect(c.state.calls).toHaveLength(0);
  });
  it("requires explicit loopback HTTP opt-in", async () => {
    const c = await setup();
    expect(() =>
      endpointFor({ ...c.config, allowLoopbackHttp: false }),
    ).toThrow();
  });
  it("session settings never write the key, and restart is unconfigured", async () => {
    const c = await setup();
    const text = await fs.readFile(
      path.join(c.root, "settings/model-settings.json"),
      "utf8",
    );
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain("encryptedKey");
    const other = new ModelSettings(path.join(c.root, "settings"));
    await other.init();
    expect(other.status().hasKey).toBe(false);
  });
  it("fails closed when OS encryption is unavailable", async () => {
    const c = await setup();
    const r = await c.service.execute({
      kind: "ai.config.set",
      config: { ...c.config, storage: "system" },
      apiKey: TOKEN,
    });
    expect(r.code).toBe("SECRET_STORAGE");
    expect(
      await fs.readFile(
        path.join(c.root, "settings/model-settings.json"),
        "utf8",
      ),
    ).not.toContain(TOKEN);
  });
  it("persists only a protected envelope and handles unavailable decryption without plaintext fallback", async () => {
    const cipherKey = randomBytes(32);
    const protector = {
      available: () => true,
      encrypt(value) {
        const iv = randomBytes(12),
          cipher = createCipheriv("aes-256-gcm", cipherKey, iv);
        const ciphertext = Buffer.concat([
          cipher.update(value, "utf8"),
          cipher.final(),
        ]);
        return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
      },
      decrypt(value) {
        const cipher = createDecipheriv(
          "aes-256-gcm",
          cipherKey,
          value.subarray(0, 12),
        );
        cipher.setAuthTag(value.subarray(12, 28));
        return Buffer.concat([
          cipher.update(value.subarray(28)),
          cipher.final(),
        ]).toString();
      },
    };
    const c = await setup("ok", true, protector);
    await unwrap(c.service, {
      kind: "ai.config.set",
      config: { ...c.config, storage: "system" },
    });
    const text = await fs.readFile(
      path.join(c.root, "settings/model-settings.json"),
      "utf8",
    );
    expect(text).not.toContain(TOKEN);
    expect(JSON.parse(text).encryptedKey).toBeTruthy();
    const restored = new ModelSettings(
      path.join(c.root, "settings"),
      protector,
    );
    await restored.init();
    expect(restored.status().hasKey).toBe(true);
    expect(JSON.stringify(restored.status())).not.toContain(TOKEN);
    const locked = new ModelSettings(path.join(c.root, "settings"));
    await locked.init();
    expect(locked.status().keyState).toBe("locked");
    expect(locked.status().hasKey).toBe(false);
  });
  it("changing endpoint clears prior key unless explicitly replaced", async () => {
    const c = await setup();
    const r = await unwrap(c.service, {
      kind: "ai.config.set",
      config: { ...c.config, baseUrl: "https://new-provider.invalid/v1" },
    });
    expect(r.status.hasKey).toBe(false);
    expect(c.state.calls).toHaveLength(0);
  });
  it("clear key revokes readiness and leaves no plaintext history", async () => {
    const c = await setup();
    const r = await unwrap(c.service, {
      kind: "ai.config.set",
      config: c.config,
      clearKey: true,
    });
    expect(r.status.hasKey).toBe(false);
    expect(
      await fs.readFile(
        path.join(c.root, "settings/model-settings.json"),
        "utf8",
      ),
    ).not.toContain(TOKEN);
  });
  it("restart marks abandoned work interrupted and never resumes billing requests", async () => {
    const c = await setup();
    await c.engine.shutdown();
    const id = randomUUID();
    await fs.writeFile(
      path.join(c.root, "jobs", id + ".json"),
      JSON.stringify({
        id,
        sourceProjectId: c.project.id,
        sourceRevision: 0,
        createdAt: new Date().toISOString(),
        endpoint: c.url + "/chat/completions",
        model: "synthetic-protocol-model",
        tableTotal: 2,
        completedTables: 0,
        payloadSha256: "0".repeat(64),
        status: "running",
        stage: "requesting",
      }),
    );
    const engine = new GenerationEngine(
      path.join(c.root, "jobs"),
      c.store,
      new ModelSettings(path.join(c.root, "settings")),
    );
    await engine.init();
    engines.push(engine);
    const service = new DesktopService(c.store, engine);
    const r = await unwrap(service, { kind: "ai.job.get", id });
    expect(r.job.status).toBe("interrupted");
    expect(c.state.calls).toHaveLength(0);
    expect(
      (await unwrap(service, { kind: "ai.config.get" })).status.hasKey,
    ).toBe(false);
  });
  it("strictly rejects duplicate source-column assignment", () => {
    const t = { table_id: "table", columns: [{ column_id: "c" }] };
    expect(() =>
      parseProposal(
        {
          terms: [
            {
              name: "name",
              description: "",
              attributes: [
                { source_column: "c", display_name: "x", description: "" },
                { source_column: "c", display_name: "y", description: "" },
              ],
            },
          ],
        },
        t,
        randomUUID(),
      ),
    ).toThrow();
  });
});

describe("offline previews cannot authorize a later send", () => {
  it("shows real template without choosing endpoint/model/key and cannot be started", async () => {
    const c = await setup("ok", false);
    const p = await planFor(c);
    expect(p.readiness).toBe("offline");
    expect(p.endpoint).toBe("");
    expect(p.model).toBe("");
    expect(JSON.parse(p.requests[0].body)).not.toHaveProperty("model");
    const attempt = await c.service.execute({
      kind: "ai.start",
      planId: p.id,
      consent: true,
    });
    expect(attempt.code).toBe("PREVIEW_ONLY");
    expect(c.state.calls).toHaveLength(0);
  });
  it("requires a new preview after configuration, not promotion of offline consent", async () => {
    const c = await setup("ok", false);
    const p = await planFor(c);
    await unwrap(c.service, {
      kind: "ai.config.set",
      config: c.config,
      apiKey: TOKEN,
    });
    expect(
      (
        await c.service.execute({
          kind: "ai.start",
          planId: p.id,
          consent: true,
        })
      ).code,
    ).toBe("PREVIEW_ONLY");
    expect(c.state.calls).toHaveLength(0);
    const fresh = await planFor(c);
    expect(fresh.readiness).toBe("sendable");
    const { job } = await unwrap(c.service, {
      kind: "ai.start",
      planId: fresh.id,
      consent: true,
    });
    expect((await waitFor(c.service, job.id)).status).toBe("succeeded");
  });
});

it('terminal cancellation is immediately reusable through public APIs without sleep-based retries',async()=>{const c=await setup('slow');for(let i=0;i<5;i++){c.state.mode='slow';const entered=new Promise(resolve=>c.state.entered=resolve),plan=await planFor(c),{job}=await unwrap(c.service,{kind:'ai.start',planId:plan.id,consent:true});await entered;await unwrap(c.service,{kind:'ai.cancel',id:job.id});expect((await waitFor(c.service,job.id)).status).toBe('cancelled');c.state.mode='ok';const retry=await planFor(c),started=await unwrap(c.service,{kind:'ai.start',planId:retry.id,consent:true});expect((await waitFor(c.service,started.job.id)).status).toBe('succeeded');}});
