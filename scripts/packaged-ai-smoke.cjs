// Linux Electron Node-mode / ASAR protocol smoke. No renderer, GUI, Windows, or real model.
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
(async () => {
  const archive = path.resolve("release-v8/linux-unpacked/resources/app.asar");
  const load = (name) =>
    import(
      pathToFileURL(path.join(archive, "dist-node-v10/core/", name + ".js")).href
    );
  const { DesktopService } = await load("service");
  const { ProjectStore } = await load("store");
  const { ModelSettings } = await load("ai/settings");
  const { GenerationEngine } = await load("ai/engine");
  const { tablesOf } = await load("model");
  const root = await fs.mkdtemp(
    path.join(os.tmpdir(), "ontology-packaged-ai-"),
  );
  let calls = 0;
  const server = http.createServer(async (req, res) => {
    const pieces = [];
    for await (const part of req) pieces.push(part);
    const input = JSON.parse(Buffer.concat(pieces).toString());
    const { table } = JSON.parse(input.messages[1].content);
    calls++;
    const output = {
      terms: [
        {
          name: "ASAR协议合成",
          description: "非真实模型推理",
          attributes: table.columns.map((c) => ({
            source_column: c.column_id,
            display_name: c.name,
            description: "协议测试",
          })),
        },
      ],
    };
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        choices: [
          {
            finish_reason: "stop",
            message: { content: JSON.stringify(output) },
          },
        ],
      }),
    );
  });
  let engine;
  try {
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    const store = new ProjectStore(path.join(root, "projects"));
    await store.init();
    engine = new GenerationEngine(
      path.join(root, "jobs"),
      store,
      new ModelSettings(path.join(root, "settings")),
    );
    await engine.init();
    const service = new DesktopService(store, engine);
    const run = async (command) => {
      const r = await service.execute(command);
      assert.equal(r.ok, true, r.message);
      return r.value;
    };
    const { project } = await run({ kind: "demo" });
    await run({
      kind: "ai.config.set",
      config: {
        baseUrl: `http://127.0.0.1:${server.address().port}/v1`,
        model: "synthetic-packaged-protocol",
        timeoutSeconds: 5,
        allowLoopbackHttp: true,
        storage: "session",
      },
      apiKey: "SYNTHETIC_NON_SECRET_PACKAGE_TOKEN",
    });
    const { plan } = await run({
      kind: "ai.plan",
      projectId: project.id,
      revision: project.revision,
      tableIds: tablesOf(project.model).map((t) => t.id),
      instructions: "合成协议测试",
    });
    assert.equal(calls, 0);
    let { job } = await run({
      kind: "ai.start",
      planId: plan.id,
      consent: true,
    });
    const end = Date.now() + 10000;
    while (
      ["queued", "running", "cancelling"].includes(job.status) &&
      Date.now() < end
    ) {
      await new Promise((r) => setTimeout(r, 25));
      ({ job } = await run({ kind: "ai.job.get", id: job.id }));
    }
    assert.equal(job.status, "succeeded", JSON.stringify(job));
    assert.equal(calls, 2);
    const draft = await store.open(job.resultProjectId);
    assert.equal(draft.source, "ai");
    const exported = await run({ kind: "export", id: draft.id });
    assert.ok(exported.text.includes("ASAR协议合成"));
    process.stdout.write(
      JSON.stringify(
        {
          status: "passed",
          upstream_prompt_loaded_from_asar: true,
          real_loopback_http_protocol: true,
          generated_draft_reopened_and_exported: true,
          secrets: "synthetic_session_only",
          provider_calls: calls,
          live_model: "not_tested",
          gui: "not_started",
          windows_runtime: "not_tested",
          runtime: process.versions,
        },
        null,
        2,
      ) + "\n",
    );
  } finally {
    await engine?.shutdown();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    await fs.rm(root, { recursive: true, force: true });
  }
})().catch((error) => {
  process.stderr.write(String(error) + "\n");
  process.exitCode = 1;
});
