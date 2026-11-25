// HEADLESS acceptance driver, never shipped to end users; loads only the copied release ASAR.
const path = require("node:path"),
  fs = require("node:fs/promises"),
  os = require("node:os"),
  assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url"),
  { createRequire } = require("node:module"),
  { performance } = require("node:perf_hooks");
(async () => {
  const appRoot = path.resolve(process.argv[2]),
    out = path.resolve(process.argv[3]);
  await fs.mkdir(out, { recursive: true });
  const archive = path.join(appRoot, "resources/app.asar"),
    req = createRequire(path.join(archive, "package.json"));
  const load = (n) =>
    import(
      pathToFileURL(path.join(archive, "dist-node-v10/core", n + ".js")).href
    );
  const { createRuntime } = await load("bootstrap"),
    { tablesOf } = await load("model"),
    pkg = req("./package.json");
  const initSqlJs = req("sql.js"),
    SQL = await initSqlJs({
      locateFile: () => req.resolve("sql.js/dist/sql-wasm.wasm"),
      useOldExtensionFunctions: false,
    });
  let active,
    tag = "",
    fetches = [],
    external = 0,
    samples = [];
  const nativeFetch = globalThis.fetch;
  globalThis.fetch = async (input, options) => {
    const u = new URL(typeof input === "string" ? input : input.url);
    if (u.hostname !== "127.0.0.1") {
      external++;
      throw Error("Unexpected external destination");
    }
    const t = performance.now();
    const r = await nativeFetch(input, options);
    if (u.pathname.endsWith("/chat/completions")) {
      const entry = {
        run: tag,
        request: JSON.parse(options.body),
        httpStatus: r.status,
        response: await r.clone().json(),
        httpMs: performance.now() - t,
      };
      assert(!JSON.stringify(entry).includes("ROW_PRIVATE_SYNTHETIC_"));
      fetches.push(entry);
    }
    return r;
  };
  const run = async (c) => {
    const r = await active.service.execute(c);
    assert(r.ok, `${r.code}: ${r.message}`);
    return r.value;
  };
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  async function jobEnd(id, max = 180000) {
    const until = Date.now() + max;
    for (;;) {
      const { job } = await run({ kind: "ai.job.get", id });
      if (!["queued", "running", "cancelling"].includes(job.status)) {await pause(50);return job;}
      assert(Date.now() < until, "job timed out in acceptance harness");
      await pause(100);
    }
  }
  const report = {
    kind: "actual packaged Linux CPU local inference, NOT fixture / GUI / native Windows",
    version: pkg.version,
    model:
      "Qwen/Qwen2.5-1.5B-Instruct-GGUF@91cad51170dc346986eccefdc2dd33a9da36ead9 Q4_K_M",
    modelSha256:
      "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e",
    hardware: {
      cpu: os.cpus()[0].model,
      cores: os.cpus().length,
      ramBytes: os.totalmem(),
      availableAtStart: os.freemem(),
      loadStart: os.loadavg(),
      os: os.release(),
      electron: process.versions.electron,
      node: process.versions.node,
    },
    profiledNotForPerformance:process.argv[4]==="trace",
    method:
      "5 new stores; each cold application and inference process, warmed OS file cache allowed; 2 synthetic SQLite tables per run; no compiler/package jobs intentionally run during measurement. Includes automatic hash check, model start, generation, structured validation, independent draft, automated manual-edit commands, export, fresh runtime reopen and YAML re-import. No comparison or general speed guarantee.",
    runs: [],
    failures: [],
    network: { externalFetchAttempts: 0 },
  };
  const timer = setInterval(async () => {
    try {
      const pid = active?.generation.settings.local?.enginePid;
      if (!pid) return;
      const status = await fs.readFile(`/proc/${pid}/status`, "utf8"),
        stat = await fs.readFile(`/proc/${pid}/stat`, "utf8");
      const words = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
      samples.push({
        run: tag,
        pid,
        at: performance.now(),
        rssKiB: Number(status.match(/VmRSS:\s+(\d+)/)?.[1] ?? 0),
        hwmKiB: Number(status.match(/VmHWM:\s+(\d+)/)?.[1] ?? 0),
        cpuTicks: Number(words[11]) + Number(words[12]),
      });
    } catch {}
  }, 200);
  timer.unref();
  async function startStore(root) {
    active = await createRuntime(root, {
      version: pkg.version,
      localBundleDirectory: path.join(appRoot, "resources/local-inference"),
    });
  }
  try {
    const iterations=process.argv[4]==="trace"?1:5;
    for (let i = 0; i < iterations; i++) {
      tag = `real-${i + 1}`;
      const root = path.resolve(`store-${i}`),
        start = performance.now();
      await startStore(root);
      const health = (await run({ kind: "app.health" })).report;
      assert.equal(health.firstRun, true);
      const state = (await run({ kind: "ai.config.get" })).status;
      assert.equal(state.mode, "local");
      assert(state.ready, JSON.stringify(state));
      assert.equal(state.hasKey, false);
      const db = new SQL.Database();
      db.run(
        `CREATE TABLE warehouse_stock_${i}(sku_code TEXT PRIMARY KEY, warehouse_code TEXT NOT NULL, available_qty INTEGER NOT NULL, reserved_qty INTEGER NOT NULL); CREATE TABLE replenishment_orders_${i}(order_id INTEGER PRIMARY KEY, sku_code TEXT NOT NULL REFERENCES warehouse_stock_${i}(sku_code), requested_qty INTEGER NOT NULL, requested_date TEXT); INSERT INTO warehouse_stock_${i} VALUES('ROW_PRIVATE_SYNTHETIC_${i}','WH_X',17,3);`,
      );
      const sqlite = Buffer.from(db.export());
      db.close();
      await fs.writeFile(path.join(out, `input-${i + 1}.sqlite`), sqlite);
      const source = (
        await run({
          kind: "import",
          name: `真实推理验收仓储${i + 1}（合成业务）`,
          filename: `warehouse-${i + 1}.sqlite`,
          content: sqlite.toString("base64"),
        })
      ).project;
      const tables = tablesOf(source.model);
      assert.equal(tables.length, 2);
      assert(!JSON.stringify(source.model).includes("ROW_PRIVATE_SYNTHETIC_"));
      const before = fetches.length;
      const contextDenied=await active.service.execute({kind:"ai.plan",projectId:source.id,revision:source.revision,tableIds:tables.map(t=>t.id),instructions:"仓储补货"});assert.equal(contextDenied.ok,false);assert.equal(contextDenied.code,"LOCAL_CONTEXT");assert.equal(fetches.length,before);
      const { plan } = await run({
        kind: "ai.plan",
        projectId: source.id,
        revision: source.revision,
        tableIds: tables.map((t) => t.id),
        instructions:
          "",
      });
      assert.equal(plan.mode, "local");
      assert.equal(plan.readiness, "sendable");
      assert.equal(fetches.length, before);
      assert(!JSON.stringify(plan).includes("ROW_PRIVATE_SYNTHETIC_"));
      const denied = await active.service.execute({
        kind: "ai.start",
        planId: plan.id,
        consent: false,
      });
      assert.equal(denied.ok, false);
      assert.equal(fetches.length, before);
      const genStart = performance.now(),
        started = await run({
          kind: "ai.start",
          planId: plan.id,
          consent: true,
        }),
        job = await jobEnd(started.job.id);
      const generationMs = performance.now() - genStart;
      assert.equal(job.status, "succeeded", JSON.stringify(job));
      assert.equal(job.completedTables, 2);
      assert.equal(fetches.length - before, 2);
      let draft = (await run({ kind: "open", id: job.resultProjectId }))
        .project;
      assert.notEqual(draft.id, source.id);
      assert.equal(draft.source, "ai");
      assert.equal(draft.reviewedTermIds.length, 0);
      assert.equal(draft.model.semantic_layer.terms.length, 2);
      assert.deepEqual(
        (await run({ kind: "open", id: source.id })).project,
        source,
      );
      const rawTerms = structuredClone(draft.model.semantic_layer.terms);
      for (const term of rawTerms) {
        assert(/[\u4e00-\u9fff]/.test(term.name), "Chinese term name expected");
        for (const a of term.columns_attributes)
          assert(/[\u4e00-\u9fff]/.test(a.name), "Chinese field name expected");
        draft = (
          await run({
            kind: "edit",
            id: draft.id,
            revision: draft.revision,
            termId: term.id,
            name: term.name + "（人工复核）",
            description:
              term.description + "；验收中编辑并确认，仍需业务人员判断。",
            attributes: term.columns_attributes.map((a, n) => ({
              id: a.id,
              name: a.name + (n === 0 ? "（已校对）" : ""),
              description: a.description,
            })),
            reviewed: true,
          })
        ).project;
      }
      assert.equal(draft.reviewedTermIds.length, 2);
      const exported = await run({ kind: "export", id: draft.id });
      assert(!exported.text.includes("ROW_PRIVATE_SYNTHETIC_"));
      await fs.writeFile(
        path.join(out, `reviewed-${i + 1}.yaml`),
        exported.text,
      );
      const pid = active.generation.settings.local.enginePid;
      await active.shutdown();
      await startStore(root);
      assert.deepEqual(
        (await run({ kind: "open", id: draft.id })).project,
        draft,
      );
      const reimport = (
        await run({
          kind: "import",
          name: "已审核导出再导入",
          filename: "reviewed.yaml",
          content: Buffer.from(exported.text).toString("base64"),
        })
      ).project;
      assert.deepEqual(reimport.model, draft.model);
      await active.shutdown();
      active = undefined;
      const s = samples.filter((s) => s.run === tag),
        cpu = s.length > 1 ? (s.at(-1).cpuTicks - s[0].cpuTicks) / 100 : 0;
      report.runs.push({
        run: tag,
        status: "passed",
        sourceId: source.id,
        draftId: draft.id,
        terms: rawTerms,
        tableCount: 2,
        columnCount: 8,
        modelRequests: 2,
        generationMs,
        endToEndMs: performance.now() - start,
        peakEngineRssKiB: Math.max(0, ...s.map((x) => x.rssKiB)),
        engineCpuSecondsSampled: cpu,
        sourceUnmodified: true,
        reviewSaveExportReopenReimport: true,
        ownedPid: pid,
      });
    }
    if(iterations===5){
    // Real model lifecycle regression, no fabricated responses.
    tag = "lifecycle";
    const root = path.resolve("lifecycle");
    await startStore(root);
    const p = (await run({ kind: "demo" })).project;
    const tableIds = [tablesOf(p.model)[0].id];
    const startGeneration = async () => {
      const { plan } = await run({
        kind: "ai.plan",
        projectId: p.id,
        revision: p.revision,
        tableIds,
        instructions: "",
      });
      return (await run({ kind: "ai.start", planId: plan.id, consent: true }))
        .job;
    };
    let j = await startGeneration();
    while (!active.generation.settings.local.enginePid) await pause(20);
    await run({ kind: "ai.cancel", id: j.id });
    j = await jobEnd(j.id);
    assert.equal(j.status, "cancelled");
    await pause(500);
    assert.equal(active.generation.settings.local.enginePid, undefined);
    report.lifecycle = { cancelDuringActualModelStartup: "passed" };
    await run({ kind: "ai.local.control", action: "check" });
    j = await startGeneration();
    while (active.generation.settings.local.status().state !== "running") {
      await pause(50);
      assert.equal(
        (await run({ kind: "ai.job.get", id: j.id })).job.status,
        "running",
      );
    }
    process.kill(active.generation.settings.local.enginePid, "SIGKILL");
    j = await jobEnd(j.id);
    assert.equal(j.status, "failed");
    await pause(200);
    assert.equal(active.generation.settings.status().mode, "local");
    assert.equal(
      active.generation.settings.local.status().errorCode,
      "LOCAL_EXITED",
    );
    report.lifecycle.actualInferenceChildExit = {
      status: "passed",
      jobError: j.errorCode,
    };
    await run({ kind: "ai.local.control", action: "check" });
    j = await startGeneration();
    j = await jobEnd(j.id);
    assert.equal(j.status, "succeeded", JSON.stringify(j));
    report.lifecycle.restartAndRealRegeneration = "passed";
    await active.shutdown();
    active = undefined;
    }
    // Missing/corrupt installed resources must never silently fall back to the cloud.
    for(const failure of ["missing","corrupt"]){const bad=path.resolve("bundle-"+failure);await fs.mkdir(path.join(bad,"models"),{recursive:true});if(failure==="corrupt")await fs.writeFile(path.join(bad,"models/qwen2.5-1.5b-instruct-q4_k_m.gguf"),"NOT_A_MODEL");active=await createRuntime(path.resolve("failure-"+failure),{version:pkg.version,localBundleDirectory:bad});const s=active.generation.settings.status();assert.equal(s.mode,"local");assert.equal(s.ready,false);assert.equal(s.local.errorCode,failure==="missing"?"LOCAL_MISSING":"LOCAL_CORRUPT");await active.shutdown();active=undefined;}
    report.installedMissingCorruptResources="passed";
    report.network.externalFetchAttempts = external;
    assert.equal(external, 0);
    report.network.actualModelChatRequests = fetches.length;
    report.status = "passed";
  } catch (e) {
    report.status = "failed";
    report.failures.push(String(e));
    throw e;
  } finally {
    clearInterval(timer);
    await active?.shutdown();
    report.hardware.loadEnd = os.loadavg();
    const times = report.runs.map((r) => r.endToEndMs).sort((a, b) => a - b),
      gen = report.runs.map((r) => r.generationMs).sort((a, b) => a - b);
    report.observed = {
      n: times.length,
      endToEndMs: {
        median: times[Math.floor(times.length / 2)],
        min: times[0],
        max: times.at(-1),
      },
      generationMs: {
        median: gen[Math.floor(gen.length / 2)],
        min: gen[0],
        max: gen.at(-1),
      },
    };
    await fs.writeFile(
      path.join(out, "report.json"),
      JSON.stringify(report, null, 2) + "\n",
    );
    await fs.writeFile(
      path.join(out, "actual-requests-responses.json"),
      JSON.stringify(fetches, null, 2) + "\n",
    );
    await fs.writeFile(
      path.join(out, "process-samples.json"),
      JSON.stringify(samples, null, 2) + "\n",
    );
    console.log(
      JSON.stringify(
        {
          status: report.status,
          observed: report.observed,
          lifecycle: report.lifecycle,
          failures: report.failures,
        },
        null,
        2,
      ),
    );
  }
})().catch((e) => {
  console.error(String(e));
  process.exitCode = 1;
});
