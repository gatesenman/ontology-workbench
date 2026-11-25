import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
const origin = "http://127.0.0.1:4326";
const home = await fetch(origin);
assert.equal(home.status, 200);
const cookie = home.headers.get("set-cookie")?.split(";")[0];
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
  const result = await response.json();
  assert.equal(result.ok, true, result.message);
  return result.value;
}
const list = await command({ kind: "list" });
let project = list.projects.find((p) => p.name === "本地模型 · 合成SQLite验收");
if(!project)project=(await command({kind:"import",name:"本地模型 · 合成SQLite验收",filename:"synthetic-warehouse.sqlite",content:(await fs.readFile("../evidence/local-model/dev2-packaged-e2e/measured/input-1.sqlite")).toString("base64")})).project;
const settings = (await command({ kind: "ai.config.get" })).status;
assert.equal(settings.hasKey, false);assert.equal(settings.mode,"local");assert.equal(settings.ready,true);
assert.equal(settings.config.baseUrl, "");
const receipt = {
  url: origin + "/#project=" + project.id + "&view=ai",
  project: project.id,
  data: "New synthetic SQLite metadata project only; no desktop or old-browser projects copied",
  fixtureUrl: "http://127.0.0.1:4322/v1",
  model: "ontology-synthetic-fixture-v1",
  publicNonSecretMarker: "SYNTHETIC_GUI_FIXTURE_ONLY",
  optionalContext: "本地模式业务背景已明确禁用，请保持空；在线夹具才可输入仅合成演示。请人工复核模型术语和属性。",
  realModel:"Qwen2.5-1.5B-Instruct-GGUF Q4_K_M, 1117320736 bytes, SHA256 6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e",
  instructions:
    "DEFAULT REAL LOCAL: select 2 tables, preview actual local schema-constrained request, explicitly consent, generate (~30 seconds on this box), open independent draft, correct inventory term and review/export. No endpoint/model ID/key to enter. Optional online fixture only: explicitly choose online, enter fixed synthetic fixture settings, allow loopback HTTP, save session, re-preview and consent; fixture is NOT a real model.",
  nativeDesktop:
    "Close old Electron via GUI, then normally launch release-v8/linux-unpacked/ontology-workbench-desktop (no sandbox-disabling flags). Actual packaged Linux app has intentionally independent desktop userData. New default local mode requires no localhost setup. Windows native still NOT tested.",
};
await fs.writeFile(
  "../evidence/local-model/dev2-gui-handoff.json",
  JSON.stringify(receipt, null, 2) + "\n",
);
console.log(JSON.stringify(receipt, null, 2));
