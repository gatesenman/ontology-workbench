// CI-only: place the SHA256-verified model and CI-built Windows engines into the same
// local-bundle/packaged layout as the local build, then refresh the win32-x64 entries of
// resources/local-model/manifest.json (the app re-verifies these hashes at runtime).
// Usage: node scripts/ci/assemble-windows-bundle.mjs <enginesDir> <model.gguf>
import { promises as fs, createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import assert from "node:assert/strict";

const MODEL_NAME = "qwen2.5-1.5b-instruct-q4_k_m.gguf";
const MODEL_BYTES = 1117320736;
const MODEL_SHA256 = "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e";
const ENGINES = ["cpu-probe.exe", "llama-server-avx2.exe", "llama-server.exe"];

const [enginesDir, modelFile] = process.argv.slice(2);
assert(enginesDir && modelFile, "usage: assemble-windows-bundle.mjs <enginesDir> <model.gguf>");

async function sha256(file) {
  const h = createHash("sha256");
  for await (const b of createReadStream(file)) h.update(b);
  return h.digest("hex");
}

assert.equal((await fs.stat(modelFile)).size, MODEL_BYTES, "model size");
assert.equal(await sha256(modelFile), MODEL_SHA256, "model sha256");

const packaged = path.resolve("local-bundle/packaged");
const engineDest = path.join(packaged, "engines/win32-x64");
const modelDest = path.join(packaged, "models");
await fs.mkdir(engineDest, { recursive: true });
await fs.mkdir(modelDest, { recursive: true });
const modelTarget = path.join(modelDest, MODEL_NAME);
await fs.rm(modelTarget, { force: true });
await fs.copyFile(modelFile, modelTarget);
assert.equal(await sha256(modelTarget), MODEL_SHA256, "copied model sha256");

const files = [];
for (const name of ENGINES) {
  const src = path.join(enginesDir, name);
  const dst = path.join(engineDest, name);
  await fs.copyFile(src, dst);
  const head = Buffer.alloc(2);
  const fh = await fs.open(dst, "r");
  await fh.read(head, 0, 2, 0);
  await fh.close();
  assert.equal(head.toString("latin1"), "MZ", `${name} is not a PE executable`);
  files.push({ path: `engines/win32-x64/${name}`, bytes: (await fs.stat(dst)).size, sha256: await sha256(dst) });
}

const manifestPath = path.resolve("resources/local-model/manifest.json");
const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
assert.equal(manifest.model.path, `models/${MODEL_NAME}`);
assert.equal(manifest.model.sha256, MODEL_SHA256);
assert.equal(manifest.model.bytes, MODEL_BYTES);
manifest.platforms["win32-x64"] = {
  executable: "engines/win32-x64/llama-server.exe",
  files,
  cpuProbe: "engines/win32-x64/cpu-probe.exe",
  avx2Executable: "engines/win32-x64/llama-server-avx2.exe",
};
await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
console.log(JSON.stringify({ model: manifest.model, win32: files }, null, 2));
