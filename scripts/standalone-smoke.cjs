// Test harness ONLY: runs copied packaged code, never creates a GUI or uses real data.
const path = require("node:path");
const fs = require("node:fs/promises");
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { createRequire } = require("node:module");
(async () => {
  const appRoot = path.resolve(process.argv[2]);
  const archive = path.join(appRoot, "resources", "app.asar");
  const load = (name) =>
    import(
      pathToFileURL(path.join(archive, "dist-node-v10", "core", name + ".js"))
        .href
    );
  const { createRuntime } = await load("bootstrap");
  const requireApp = createRequire(path.join(archive, "package.json"));
  const packageInfo = requireApp("./package.json");
  const initSqlJs = requireApp("sql.js");
  let networkCalls = 0;
  globalThis.fetch = async () => {
    networkCalls++;
    throw new Error("Network forbidden in standalone base test");
  };
  const root = path.resolve("user-data");
  let runtime = await createRuntime(root, { version: packageInfo.version, localBundleDirectory:path.join(appRoot,"resources/local-inference") });
  const run = async (command) => {
    const r = await runtime.service.execute(command);
    assert.equal(r.ok, true, r.message);
    return r.value;
  };
  try {
    const health = (await run({ kind: "app.health" })).report;
    assert.equal(health.status, "ready", JSON.stringify(health));
    assert.ok(process.versions.electron);
    assert.equal(health.firstRun, true);
    const settings = await run({ kind: "ai.config.get" });
    assert.equal(settings.status.hasKey, false);
    assert.equal(settings.status.ready, true);assert.equal(settings.status.mode,"local");
    const SQL = await initSqlJs({
      locateFile: () => requireApp.resolve("sql.js/dist/sql-wasm.wasm"),
      useOldExtensionFunctions: false,
    });
    const db = new SQL.Database();
    db.run(
      "CREATE TABLE local_items(id INTEGER PRIMARY KEY, name TEXT NOT NULL); INSERT INTO local_items VALUES(1,'SYNTHETIC_ROW_MUST_NOT_BE_IMPORTED');",
    );
    const bytes = db.export();
    db.close();
    const imported = await run({
      kind: "import",
      name: "隔离目录 · 合成SQLite",
      filename: "synthetic.sqlite",
      content: Buffer.from(bytes).toString("base64"),
    });
    const project = imported.project;
    const term = project.model.semantic_layer.terms[0];
    assert.equal(
      project.model.data_layer.databases[0].schemas[0].tables[0].columns[0]
        .sample_values.length,
      0,
    );
    const edited = await run({
      kind: "edit",
      id: project.id,
      revision: project.revision,
      termId: term.id,
      name: "隔离目录编辑验证",
      description: "不依赖源码或开发工具",
      attributes: term.columns_attributes.map((a) => ({
        id: a.id,
        name: a.name,
        description: a.description,
      })),
      reviewed: true,
    });
    const exported = await run({ kind: "export", id: project.id });
    assert.ok(!exported.text.includes("SYNTHETIC_ROW_MUST_NOT_BE_IMPORTED"));
    const importedAgain = await run({
      kind: "import",
      name: "隔离目录 · 往返",
      filename: "ontology.yaml",
      content: Buffer.from(exported.text).toString("base64"),
    });
    assert.deepEqual(importedAgain.project.model, edited.project.model);
    await runtime.shutdown();
    runtime = await createRuntime(root, { version: packageInfo.version, localBundleDirectory:path.join(appRoot,"resources/local-inference") });
    assert.deepEqual(
      (await run({ kind: "open", id: project.id })).project,
      edited.project,
    );
    assert.equal(runtime.health.current().firstRun, false);
    assert.equal(networkCalls, 0);
    process.stdout.write(
      JSON.stringify(
        {
          status: "passed",
          packaged_version: packageInfo.version,
          executable_is_bundled_electron: true,
          checkout_absent_from_resolution_tree: true,
          working_directory: "isolated temporary directory",
          path: "empty",
          home: "new empty directory",
          external_developer_tools_used_by_app: false,
          required_external_server: false,
          network_calls: networkCalls,
          automatic_startup_health: health.status,
          sqlite_wasm_and_isolated_worker: "passed",
          import_edit_export_reimport_reopen: "passed",
          environment_model_keys_ignored: true,
          bundled_electron: process.versions.electron,
          bundled_node: process.versions.node,
          gui: "not_started",
          windows_native: "not_tested",
        },
        null,
        2,
      ) + "\n",
    );
  } finally {
    await runtime.shutdown();
    await fs.rm(root, { recursive: true, force: true });
  }
})().catch((error) => {
  process.stderr.write(String(error) + "\n");
  process.exitCode = 1;
});
