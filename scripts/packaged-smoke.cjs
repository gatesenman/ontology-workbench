// Node-mode archive smoke only. No BrowserWindow or renderer is created.
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
(async () => {
  const archive = path.resolve("release-v8/linux-unpacked/resources/app.asar");
  const { DesktopService } = await import(
    pathToFileURL(path.join(archive, "dist-node-v10/core/service.js")).href
  );
  const { ProjectStore } = await import(
    pathToFileURL(path.join(archive, "dist-node-v10/core/store.js")).href
  );
  const root = await fs.mkdtemp(
    path.join(os.tmpdir(), "ontology-packaged-smoke-"),
  );
  try {
    const store = new ProjectStore(root);
    await store.init();
    const service = new DesktopService(store);
    const bytes = await fs.readFile(
      "../evidence/desktop-fixtures/synthetic-sales.sqlite",
    );
    const imported = await service.execute({
      kind: "import",
      name: "Packaged synthetic fixture",
      filename: "fixture.sqlite",
      content: bytes.toString("base64"),
    });
    assert.equal(imported.ok, true, imported.message);
    assert.equal(imported.value.kind, "project");
    const result = await service.execute({
      kind: "export",
      id: imported.value.project.id,
    });
    assert.equal(result.ok, true, result.message);
    process.stdout.write(
      JSON.stringify(
        {
          archive_import: "passed",
          isolated_worker_in_asar: "passed",
          sqlite_wasm_in_asar: "passed",
          export: "passed",
          runtime: process.versions,
          gui: "not_started",
          windows_runtime: "not_tested",
        },
        null,
        2,
      ) + "\n",
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
})().catch((error) => {
  process.stderr.write(String(error) + "\n");
  process.exitCode = 1;
});
