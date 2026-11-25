// A running 4325 preview + synthetic loopback provider only; no actual model/key.
import http from "node:http";
import { promises as fs } from "node:fs";
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:4325";
const homepage = await fetch(origin);
assert.equal(homepage.status, 200);
const cookie = homepage.headers.get("set-cookie")?.split(";")[0];
assert.ok(cookie);
async function command(input) {
  const response = await fetch(origin + "/api/execute", {
    method: "POST",
    headers: {
      Origin: origin,
      Cookie: cookie,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.ok, true, result.message);
  return result.value;
}
const initial = await command({ kind: "ai.config.get" });
assert.equal(
  initial.status.hasKey,
  false,
  "Refuse to replace an existing user key.",
);
let calls = 0;
const token = "SYNTHETIC_ONLY_HTTP_ACCEPTANCE_TOKEN";
const provider = http.createServer(async (req, res) => {
  assert.equal(req.headers.authorization, "Bearer " + token);
  const chunks = [];
  for await (const part of req) chunks.push(part);
  const body = JSON.parse(Buffer.concat(chunks).toString());
  const { table } = JSON.parse(body.messages[1].content);
  calls++;
  const output = {
    terms: [
      {
        name: table.name + " · 协议合成建议",
        description: "仅为 HTTP 接口验收合成响应，未调用真实模型。",
        attributes: table.columns.map((c) => ({
          source_column: c.column_id,
          display_name: c.name,
          description: "协议合成字段定义",
        })),
      },
    ],
  };
  res.setHeader("Content-Type", "application/json");
  res.end(
    JSON.stringify({
      choices: [
        { finish_reason: "stop", message: { content: JSON.stringify(output) } },
      ],
    }),
  );
});
await new Promise((r) => provider.listen(0, "127.0.0.1", r));
try {
  await command({
    kind: "ai.config.set",
    config: {
      ...initial.status.config,
      baseUrl: `http://127.0.0.1:${provider.address().port}/v1`,
      model: "synthetic-local-protocol",
      allowLoopbackHttp: true,
      storage: "session",
    },
    apiKey: token,
  });
  const { project } = await command({ kind: "demo" });
  const tables = project.model.data_layer.databases.flatMap((d) =>
    d.schemas.flatMap((s) => s.tables),
  );
  const { plan } = await command({
    kind: "ai.plan",
    projectId: project.id,
    revision: project.revision,
    tableIds: tables.map((t) => t.id),
    instructions: "仅合成数据协议验收，无真实业务记录。",
  });
  assert.equal(calls, 0);
  let { job } = await command({
    kind: "ai.start",
    planId: plan.id,
    consent: true,
  });
  const end = Date.now() + 10000;
  while (
    ["queued", "running", "cancelling"].includes(job.status) &&
    Date.now() < end
  ) {
    await new Promise((r) => setTimeout(r, 30));
    ({ job } = await command({ kind: "ai.job.get", id: job.id }));
  }
  assert.equal(job.status, "succeeded", JSON.stringify(job));
  assert.equal(calls, 2);
  const draft = (await command({ kind: "open", id: job.resultProjectId }))
    .project;
  assert.equal(draft.source, "ai");
  assert.equal(draft.reviewedTermIds.length, 0);
  const term = draft.model.semantic_layer.terms[0];
  const saved = await command({
    kind: "edit",
    id: draft.id,
    revision: draft.revision,
    termId: term.id,
    name: "协议验收 · 人工校正术语",
    description: "合成模型响应经过人工编辑接口，不代表真实模型效果。",
    attributes: term.columns_attributes.map((a) => ({
      id: a.id,
      name: a.name,
      description: a.description,
    })),
    reviewed: true,
  });
  const reopened = (await command({ kind: "open", id: draft.id })).project;
  assert.deepEqual(reopened, saved.project);
  const exported = await command({ kind: "export", id: draft.id });
  await fs.writeFile(
    "../evidence/desktop-fixtures/ai-protocol-draft.yaml",
    exported.text,
  );
  const imported = await command({
    kind: "import",
    name: "协议验收 · AI草稿往返（合成）",
    filename: "ai-protocol-draft.yaml",
    content: Buffer.from(exported.text).toString("base64"),
  });
  assert.deepEqual(imported.project.model, reopened.model);
  assert.deepEqual(
    (await command({ kind: "open", id: project.id })).project,
    project,
  );
  for (const file of ["/favicon.png", "/favicon.ico"])
    assert.equal((await fetch(origin + file)).status, 200);
  process.stdout.write(
    JSON.stringify(
      {
        http_workflow: "passed",
        consented_provider_calls: calls,
        source_unchanged: true,
        separate_draft: true,
        edit_reopen_export_reimport: "passed",
        favicon: "passed",
        source_project: project.id,
        draft_project: draft.id,
        live_model: "not_tested",
        data: "synthetic_only",
        gui: "not_started",
      },
      null,
      2,
    ) + "\n",
  );
} finally {
  await command({
    kind: "ai.config.set",
    config: initial.status.config,
    clearKey: true,
  });
  provider.closeAllConnections();
  await new Promise((r) => provider.close(r));
}
