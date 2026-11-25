import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { createRuntime } from "../dist-node-v10/core/bootstrap.js";
import { tablesOf } from "../dist-node-v10/core/model.js";
const original = globalThis.fetch;
globalThis.fetch = (url, options) => {
  assert.equal(
    new URL(url).origin,
    "http://127.0.0.1:4322",
    "Only the fixed localhost fixture may be contacted",
  );
  return original(url, options);
};
const root = await fs.mkdtemp(path.join(os.tmpdir(), "ontology-gui-protocol-"));
const runtime = await createRuntime(root, { version: "0.2.0-dev.2" });
const run = async (c) => {
  const r = await runtime.service.execute(c);
  assert.equal(r.ok, true, r.message);
  return r.value;
};
try {
  const { project } = await run({ kind: "demo" });
  const selection = {
    kind: "ai.plan",
    projectId: project.id,
    revision: project.revision,
    tableIds: tablesOf(project.model).map((t) => t.id),
    instructions: "",
  };
  const offline = (await run(selection)).plan;
  assert.equal(offline.readiness, "offline");
  assert.equal(offline.endpoint, "");
  assert.ok(!("model" in JSON.parse(offline.requests[0].body)));
  const config = {
    baseUrl: "http://127.0.0.1:4322/v1",
    model: "ontology-synthetic-fixture-v1",
    timeoutSeconds: 5,
    allowLoopbackHttp: true,
    storage: "session",
  };
  await run({
    kind: "ai.config.set",
    config,
    apiKey: "SYNTHETIC_GUI_FIXTURE_ONLY",
  });
  const { plan } = await run(selection);
  assert.equal(plan.readiness, "sendable");
  let { job } = await run({ kind: "ai.start", planId: plan.id, consent: true });
  const end = Date.now() + 12000;
  while (
    ["queued", "running", "cancelling"].includes(job.status) &&
    Date.now() < end
  ) {
    await new Promise((r) => setTimeout(r, 50));
    ({ job } = await run({ kind: "ai.job.get", id: job.id }));
  }
  assert.equal(job.status, "succeeded", JSON.stringify(job));
  const draft = (await run({ kind: "open", id: job.resultProjectId })).project;
  assert.ok(
    draft.model.semantic_layer.terms.every((t) => t.name.includes("协议合成")),
  );
  const term = draft.model.semantic_layer.terms[0];
  await run({
    kind: "edit",
    id: draft.id,
    revision: draft.revision,
    termId: term.id,
    name: "GUI夹具·人工审核合成建议",
    description: "协议合成，不是真实模型",
    reviewed: true,
    attributes: term.columns_attributes.map((a) => ({
      id: a.id,
      name: a.name,
      description: a.description,
    })),
  });
  const exported = await run({ kind: "export", id: draft.id });
  await fs.writeFile(
    "../evidence/desktop-fixtures/v5-ai-protocol-draft.yaml",
    exported.text,
  );
  assert.deepEqual(
    (await run({ kind: "open", id: project.id })).project,
    project,
  );
  console.log(
    JSON.stringify(
      {
        status: "passed",
        offline_preview_without_config: "passed",
        real_http_fixture: "http://127.0.0.1:4322/v1",
        synthetic_only: true,
        real_model: false,
        separate_draft_review_export: "passed",
        original_unchanged: true,
        non_loopback_fetch: "forbidden_by_harness",
        gui: "not_driven",
        Windows_native: "not_tested",
      },
      null,
      2,
    ),
  );
} finally {
  await runtime.shutdown();
  globalThis.fetch = original;
  await fs.rm(root, { recursive: true, force: true });
}
