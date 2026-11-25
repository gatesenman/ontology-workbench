import { promises as fs,createReadStream } from "node:fs";
import{createHash}from"node:crypto";
import path from"node:path";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const asar = require("@electron/asar");
const archive = "release-v8/win-unpacked/resources/app.asar";
const names = asar.listPackage(archive);
for (const file of [
  "dist-node-v10/electron/main.js",
  "dist-node-v10/electron/preload.cjs",
  "dist-node-v10/core/import-worker.js",
  "node_modules/sql.js/dist/sql-wasm.wasm",
  "dist-v10/index.html",
  "resources/UPSTREAM-NOTICE.txt",
  "resources/upstream-term-system.txt",
  "resources/upstream-term-system.zh-CN.txt",
  "dist-node-v10/core/bootstrap.js",
  "dist-node-v10/core/health.js",
  "dist-node-v10/core/ai/engine.js",
  "dist-node-v10/core/ai/settings.js",
  "dist-node-v10/core/ai/provider.js",
  "dist-v10/favicon.ico",
])
  assert.ok(names.includes("/" + file), file);
for (const file of [
  "dist-node-v10/electron/main.js",
  "dist-node-v10/core/sqlite.js",
  "dist-node-v10/core/store.js",
  "dist-node-v10/core/import-worker.js",
  "dist-node-v10/core/bootstrap.js",
  "dist-node-v10/core/health.js",
  "dist-node-v10/core/ai/engine.js",
  "dist-node-v10/core/ai/provider.js",
  "dist-node-v10/core/ai/settings.js",
  "resources/upstream-term-system.txt",
  "resources/upstream-term-system.zh-CN.txt",
])
  assert.deepEqual(asar.extractFile(archive, file), await fs.readFile(file));
assert.ok(
  !names.some(
    (name) =>
      name.includes(".preview-data") ||
      name.endsWith("/.env") ||
      name.startsWith("/tests/") ||
      name.startsWith("/scripts/") ||
      name.includes("gui-fixture") ||
      name.includes("dom-test-backend"),
  ),
);
async function verifyTree(directory) {
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const file = directory + "/" + entry.name;
    if (entry.isDirectory()) await verifyTree(file);
    else if (entry.isFile())
      assert.deepEqual(
        asar.extractFile(archive, file),
        await fs.readFile(file),
        file,
      );
  }
}
await verifyTree("dist-node-v10");
await verifyTree("dist-v10");
await verifyTree("resources/local-model");
const fontManifest = JSON.parse(await fs.readFile("resources/font-icons/manifest.json", "utf8"));
const fonts = names.filter(n=> /^\/dist-v10\/assets\/codicon-[^/]+\.ttf$/.test(n));
assert.equal(fonts.length,1,"Exactly one bundled icon font");
assert.deepEqual(asar.extractFile(archive,fonts[0].slice(1)),await fs.readFile("src/renderer/assets/codicon.ttf"));
for(const file of ["LICENSE","LICENSE-CODE","NOTICE.txt","manifest.json"]){const name="resources/font-icons/"+file;assert.deepEqual(asar.extractFile(archive,name),await fs.readFile(name));}
for(const name of await fs.readdir("user-guide")){assert.deepEqual(await fs.readFile("release-v8/win-unpacked/resources/使用指南/"+name),await fs.readFile("user-guide/"+name));}
const metadata = JSON.parse(asar.extractFile(archive,"package.json"));
const pkg=JSON.parse(await fs.readFile("package.json","utf8"));assert.equal(metadata.name,pkg.name);assert.equal(metadata.version,pkg.version);
const exe=await fs.readFile("release-v8/win-unpacked/语义工作台 Ontology Workbench.exe");assert.ok(exe.includes(Buffer.from(pkg.build.productName,"utf16le")),"Windows version resource product name");
const localManifest=JSON.parse(asar.extractFile(archive,"resources/local-model/manifest.json"));
const hashes=JSON.parse(await fs.readFile("../evidence/release-candidate-v8/actual-e2e-core-sha256.json","utf8"));
for(const[n,sha]of Object.entries(hashes))assert.equal(createHash("sha256").update(asar.extractFile(archive,"dist-node-v10/core/"+n)).digest("hex"),sha,"Final package core must exactly match actual model E2E code");
for(const entry of[localManifest.model,...localManifest.platforms["win32-x64"].files]){const p=path.join("release-v8/win-unpacked/resources/local-inference",entry.path);assert.equal((await fs.stat(p)).size,entry.bytes);const h=createHash("sha256");for await(const chunk of createReadStream(p))h.update(chunk);assert.equal(h.digest("hex"),entry.sha256);}
for(const n of["manifest.json","LICENSE-Qwen.txt","LICENSE-llama.cpp.txt","NOTICE-MinGW-w64.txt","NOTICE-GCC.txt"])assert(asar.extractFile(archive,"resources/local-model/"+n).length>0);
assert(asar.extractFile(archive,"resources/local-model/NOTICE-GCC.txt").toString().includes("GCC RUNTIME LIBRARY EXCEPTION"));
assert(asar.extractFile(archive,"resources/local-model/NOTICE-GCC.txt").toString().includes("Version 3.1, 31 March 2009"));
const report = {
  default_local_weight_and_static_engines_verified:true,
  final_core_exactly_matches_real_inference_e2e:true,
  status: "passed",
  exact_font_bytes:fontManifest.fontBytes,
  font_license:fontManifest.license,
  offline_guides_and_brand_metadata_verified:true,
  code_matches_current_build: true,
  all_compiled_code_and_renderer_assets_match: true,
  bootstrap_health_and_model_adapter_present: true,
  wasm_and_preload_present: true,
  no_preview_projects_or_env_files: true,
  no_application_test_files: true,
  development_model_fixture_excluded: true,
  dependency_test_sources:
    "Zod upstream package includes its own source tests; not application data",
  archive_file_count: names.length,
  windows_native_execution: "not_tested",
};
await fs.writeFile(
  "../evidence/release-candidate-v8/windows-content-check.json",
  JSON.stringify(report, null, 2) + "\n",
);
process.stdout.write(JSON.stringify(report, null, 2) + "\n");
