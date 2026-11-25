import { promises as fs } from "node:fs";
import assert from "node:assert/strict";
const origin = "http://127.0.0.1:4325";
const home = await fetch(origin);
assert.equal(home.status, 200);
const cookie = home.headers.get("set-cookie")?.split(";")[0];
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
const bytes = await fs.readFile(
  "../evidence/desktop-fixtures/synthetic-sales.sqlite",
);
const imported = await command({
  kind: "import",
  name: "验收样例 · 合成 SQLite 数据",
  filename: "synthetic-sales.sqlite",
  content: bytes.toString("base64"),
});
assert.equal(imported.kind, "project");
const first = imported.project;
const term = first.model.semantic_layer.terms[0];
const edited = await command({
  kind: "edit",
  id: first.id,
  revision: first.revision,
  termId: term.id,
  name: "客户主体 · 合成人工审核",
  description: "真实 SQLite 结构导入后的本地人工定义，不是 AI 生成。",
  reviewed: true,
  attributes: term.columns_attributes.map((a) => ({
    id: a.id,
    name: a.name,
    description: "通过本地 HTTP 工作流保存的合成字段说明",
  })),
});
assert.equal(edited.project.revision, 1);
assert.deepEqual(edited.project.reviewedTermIds, [term.id]);
const exported = await command({ kind: "export", id: first.id });
await fs.writeFile(
  "../evidence/desktop-fixtures/v5-live-preview-export.yaml",
  exported.text,
);
const roundtrip = await command({
  kind: "import",
  name: "验收样例 · YAML 往返",
  filename: "roundtrip.yaml",
  content: Buffer.from(exported.text).toString("base64"),
});
assert.deepEqual(roundtrip.project.model, edited.project.model);
const reopened = await command({ kind: "open", id: first.id });
assert.deepEqual(reopened.project, edited.project);
await command({ kind: "demo" });
process.stdout.write(
  JSON.stringify(
    {
      status: "passed",
      real_loopback_http: true,
      sqlite_import: "passed",
      edit_and_review_save: "passed",
      safe_export_and_reimport: "passed",
      reopen: "passed",
      synthetic_project_id: first.id,
      gui_visual_validation: "not_performed",
      upstream_ai_generation: "not_connected",
    },
    null,
    2,
  ) + "\n",
);
