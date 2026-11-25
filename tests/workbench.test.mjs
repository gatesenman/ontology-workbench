import { afterEach, describe, expect, it } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
import initSqlJs from "sql.js";
import { stringify } from "yaml";
import { ProjectStore } from "../dist-node-v10/core/store.js";
import { DesktopService } from "../dist-node-v10/core/service.js";
import { demoModel } from "../dist-node-v10/core/demo.js";
import {
  importNative,
  exportNative,
} from "../dist-node-v10/core/interchange.js";
import { validateModel, tablesOf } from "../dist-node-v10/core/model.js";
import { importSqlite } from "../dist-node-v10/core/sqlite.js";
import { startPreview } from "../dist-node-v10/preview/server.js";
const require = createRequire(import.meta.url);
const directories = [];
const closers = [];
async function temporary() {
  const root = await fs.mkdtemp(
    path.join(os.tmpdir(), "ontology-workbench-test-"),
  );
  directories.push(root);
  return root;
}
async function setup() {
  const root = await temporary();
  const store = new ProjectStore(root);
  await store.init();
  return { root, store, service: new DesktopService(store) };
}
function unwrap(result) {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.message);
  return result.value;
}
function projectOf(result) {
  const value = unwrap(result);
  expect(value.kind).toBe("project");
  if (value.kind !== "project") throw new Error("Not project");
  return value.project;
}
async function sampleDatabase(sql = "") {
  const SQL = await initSqlJs({
    locateFile: () => require.resolve("sql.js/dist/sql-wasm.wasm"),
    useOldExtensionFunctions: false,
  });
  const db = new SQL.Database();
  db.run(
    "CREATE TABLE customers(id INTEGER PRIMARY KEY, name TEXT NOT NULL); CREATE TABLE orders(id INTEGER PRIMARY KEY, customer_id INTEGER REFERENCES customers(id), amount REAL); INSERT INTO customers VALUES(1, 'PRIVATE_ROW_NOT_METADATA');" +
      sql,
  );
  const bytes = db.export();
  db.close();
  return bytes;
}
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
  for (const dir of directories.splice(0))
    await fs.rm(dir, { recursive: true, force: true });
});

describe("Native model interchange matches the pinned upstream shape", () => {
  it("exports and reimports terms, mappings, and schema", () => {
    const model = demoModel();
    expect(importNative(Buffer.from(exportNative(model).text))).toEqual(model);
  });
  it("excludes sample values on export", () => {
    const model = demoModel();
    model.data_layer.databases[0].schemas[0].tables[0].columns[0].sample_values =
      ["sensitive-value"];
    const result = exportNative(model);
    expect(result.excludedSampleValues).toBe(1);
    expect(result.text).not.toContain("sensitive-value");
  });
  it("preserves SQL objects as inert content", () => {
    const model = demoModel();
    model.semantic_layer.sql_attributes.manual = [
      {
        id: "sql1",
        name: "revenue",
        description: "",
        sql: "DROP TABLE sensitive; -- not executed",
        sql_column_is: [],
        term_id: model.semantic_layer.terms[0].id,
      },
    ];
    expect(importNative(Buffer.from(exportNative(model).text))).toEqual(model);
  });
  it.each([
    "{}",
    "data_layer: {}",
    "data_layer: []\nsemantic_layer: {}",
    "semantic_model: {}\nversion: 1",
    "data_layer: {}\nsemantic_layer: {}\ncredentials: password",
  ])("rejects wrong or unsupported shape: %s", (input) => {
    expect(() => importNative(Buffer.from(input))).toThrow();
  });
  it("rejects duplicate YAML keys", () =>
    expect(() =>
      importNative(
        Buffer.from("data_layer: {}\ndata_layer: {}\nsemantic_layer: {}"),
      ),
    ).toThrow());
  it("rejects aliases", () =>
    expect(() =>
      importNative(Buffer.from("data_layer: &a {}\nsemantic_layer: *a")),
    ).toThrow());
  it("rejects custom executable tags", () =>
    expect(() =>
      importNative(
        Buffer.from("!!js/function >\n  function(){ return process.env; }"),
      ),
    ).toThrow());
  it("rejects invalid UTF-8", () =>
    expect(() => importNative(new Uint8Array([0xff, 0xff]))).toThrow());
  it("rejects oversized model file", () =>
    expect(() => importNative(new Uint8Array(4 * 1024 * 1024 + 1))).toThrow());
  it("rejects prototype keys", () =>
    expect(() =>
      importNative(
        Buffer.from("data_layer: {}\nsemantic_layer: {}\n__proto__: {x: y}"),
      ),
    ).toThrow());
  it("rejects dangling foreign key references", () => {
    const model = demoModel();
    model.data_layer.foreign_keys[0].target_column_id = "missing";
    expect(() => validateModel(model)).toThrow();
  });
  it("rejects duplicate ontology IDs", () => {
    const model = demoModel();
    model.semantic_layer.terms[1].id = model.semantic_layer.terms[0].id;
    expect(() => validateModel(model)).toThrow();
  });
  it("rejects primary keys outside their own table", () => {
    const model = demoModel();
    model.data_layer.databases[0].schemas[0].tables[0].pk = [
      "demo_col_orders_id",
    ];
    expect(() => validateModel(model)).toThrow();
  });
});

describe("Real SQLite metadata, not mock data", () => {
  it("extracts tables, columns, PK/FK without business rows", async () => {
    const imported = await importSqlite(await sampleDatabase(), "sales");
    expect(tablesOf(imported.model)).toHaveLength(2);
    expect(tablesOf(imported.model).flatMap((t) => t.columns)).toHaveLength(5);
    expect(imported.model.data_layer.foreign_keys).toHaveLength(1);
    expect(JSON.stringify(imported)).not.toContain("PRIVATE_ROW_NOT_METADATA");
    expect(imported.warnings.join()).toContain("不是 AI");
  });
  it("handles quoted table and column identifiers without executing them", async () => {
    const imported = await importSqlite(
      await sampleDatabase(
        'CREATE TABLE "strange\"\"; DROP TABLE orders;--" ("col\"\"umn" TEXT);',
      ),
      "quoted",
    );
    expect(tablesOf(imported.model)).toHaveLength(3);
    expect(
      tablesOf(imported.model).find((t) => t.name === "orders"),
    ).toBeTruthy();
  });
  it("handles composite PK and implicit FK targets", async () => {
    const bytes = await sampleDatabase(
      "CREATE TABLE parent(a TEXT,b TEXT,PRIMARY KEY(a,b)); CREATE TABLE child(a TEXT,b TEXT,FOREIGN KEY(a,b) REFERENCES parent);",
    );
    const imported = await importSqlite(bytes, "composite");
    expect(imported.model.data_layer.foreign_keys).toHaveLength(3);
  });
  it("keeps SQLite declared nullability instead of inventing NOT NULL for text primary keys", async () => {
    const imported = await importSqlite(
      await sampleDatabase("CREATE TABLE text_key(code TEXT PRIMARY KEY);"),
      "nullable",
    );
    const key = tablesOf(imported.model).find((t) => t.name === "text_key");
    expect(key.pk).toEqual(["code"]);
    expect(key.columns[0].is_nullable).toBe(true);
  });
  it("does not case-fold distinct non-ASCII SQLite identifiers", async () => {
    const imported = await importSqlite(
      await sampleDatabase(
        'CREATE TABLE "Ä"(id INTEGER PRIMARY KEY); CREATE TABLE "ä"(id INTEGER PRIMARY KEY); CREATE TABLE linked(ref INTEGER REFERENCES "ä"(id));',
      ),
      "unicode",
    );
    const targetTable = tablesOf(imported.model).find((t) => t.name === "ä");
    const sourceTable = tablesOf(imported.model).find(
      (t) => t.name === "linked",
    );
    expect(
      imported.model.data_layer.foreign_keys.find(
        (fk) => fk.source_column_id === sourceTable.columns[0].id,
      ).target_column_id,
    ).toBe(targetTable.columns[0].id);
  });
  it("rejects invalid SQLite bytes", async () => {
    await expect(
      importSqlite(Buffer.from("not sqlite"), "invalid"),
    ).rejects.toThrow();
  });
  it("rejects empty SQLite databases rather than simulating content", async () => {
    const SQL = await initSqlJs({
      locateFile: () => require.resolve("sql.js/dist/sql-wasm.wasm"),
      useOldExtensionFunctions: false,
    });
    const db = new SQL.Database();
    db.run("PRAGMA user_version=1");
    const bytes = db.export();
    db.close();
    await expect(importSqlite(bytes, "empty")).rejects.toThrow();
  });
});

describe("Project persistence and failure recovery", () => {
  it("creates a project and reopens it from a fresh store instance", async () => {
    const { root, service } = await setup();
    const p = projectOf(
      await service.execute({ kind: "create", name: "销售项目" }),
    );
    const reopened = new DesktopService(new ProjectStore(root));
    expect(
      projectOf(await reopened.execute({ kind: "open", id: p.id })),
    ).toEqual(p);
  });
  it("saves reviewed term and attributes; export reimport retains semantic edits", async () => {
    const { service } = await setup();
    const p = projectOf(await service.execute({ kind: "demo" }));
    const term = p.model.semantic_layer.terms[0];
    const edited = projectOf(
      await service.execute({
        kind: "edit",
        id: p.id,
        revision: p.revision,
        termId: term.id,
        name: "企业客户",
        description: "经过人工核验的定义",
        reviewed: true,
        attributes: term.columns_attributes.map((a) => ({
          id: a.id,
          name: a.name + "已核验",
          description: "字段说明",
        })),
      }),
    );
    expect(edited.revision).toBe(1);
    expect(edited.reviewedTermIds).toEqual([term.id]);
    const exported = unwrap(
      await service.execute({ kind: "export", id: p.id }),
    );
    expect(exported.kind).toBe("export");
    const again = projectOf(
      await service.execute({
        kind: "import",
        name: "往返模型",
        filename: "edited.yaml",
        content: Buffer.from(exported.text).toString("base64"),
      }),
    );
    expect(again.model).toEqual(edited.model);
    expect(again.reviewedTermIds).toEqual([]);
    expect(again.id).not.toBe(p.id);
  });
  it("imports a real SQLite file through isolated worker, never overwrites", async () => {
    const { service } = await setup();
    const content = Buffer.from(await sampleDatabase()).toString("base64");
    const first = projectOf(
      await service.execute({
        kind: "import",
        name: "same",
        filename: "real.sqlite",
        content,
      }),
    );
    const second = projectOf(
      await service.execute({
        kind: "import",
        name: "same",
        filename: "real.sqlite",
        content,
      }),
    );
    expect(first.id).not.toBe(second.id);
    const listed = unwrap(await service.execute({ kind: "list" }));
    expect(listed.projects).toHaveLength(2);
  });
  it("rejects edits with foreign attribute IDs without changing revision", async () => {
    const { service } = await setup();
    const p = projectOf(await service.execute({ kind: "demo" }));
    const result = await service.execute({
      kind: "edit",
      id: p.id,
      revision: 0,
      termId: p.model.semantic_layer.terms[0].id,
      name: "invalid",
      description: "",
      reviewed: false,
      attributes: [{ id: "foreign", name: "x", description: "" }],
    });
    expect(result.ok).toBe(false);
    expect(
      projectOf(await service.execute({ kind: "open", id: p.id })),
    ).toEqual(p);
  });
  it("rejects stale revision and serializes competing saves", async () => {
    const { store, service } = await setup();
    const p = projectOf(await service.execute({ kind: "demo" }));
    const results = await Promise.allSettled([
      store.update(p.id, 0, (p) => ({ ...p, name: "first" })),
      store.update(p.id, 0, (p) => ({ ...p, name: "second" })),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await store.open(p.id)).name).toBe("first");
  });
  it("recovers prior valid version and preserves damaged file", async () => {
    const { root, service, store } = await setup();
    const p = projectOf(await service.execute({ kind: "demo" }));
    await store.update(p.id, 0, (p) => ({ ...p, name: "new revision" }));
    await fs.writeFile(path.join(root, p.id + ".json"), "{damaged");
    const listed = unwrap(await service.execute({ kind: "list" }));
    expect(listed.issues[0].recoverable).toBe(true);
    const recovered = projectOf(
      await service.execute({ kind: "recover", id: p.id }),
    );
    expect(recovered.name).toBe(p.name);
    const damaged = (await fs.readdir(root)).find((n) =>
      n.includes(".damaged-"),
    );
    expect(await fs.readFile(path.join(root, damaged), "utf8")).toBe(
      "{damaged",
    );
  });
  it("does not roll back a healthy project via recovery endpoint", async () => {
    const { service, store } = await setup();
    const p = projectOf(await service.execute({ kind: "demo" }));
    await store.update(p.id, 0, (p) => ({ ...p, name: "healthy" }));
    expect(await service.execute({ kind: "recover", id: p.id })).toMatchObject({
      ok: false,
      code: "NOT_CORRUPT",
    });
    expect((await store.open(p.id)).name).toBe("healthy");
  });
  it("bad import leaves existing project unchanged, then valid operations recover", async () => {
    const { service } = await setup();
    const p = projectOf(await service.execute({ kind: "demo" }));
    expect(
      (
        await service.execute({
          kind: "import",
          name: "bad",
          filename: "bad.yaml",
          content: Buffer.from("invalid: true").toString("base64"),
        })
      ).ok,
    ).toBe(false);
    expect(
      projectOf(await service.execute({ kind: "open", id: p.id })),
    ).toEqual(p);
    expect(
      projectOf(
        await service.execute({ kind: "create", name: "after failure" }),
      ).name,
    ).toBe("after failure");
  });
  it.each(["../escape", "/etc/passwd", "not-a-uuid"])(
    "rejects untrusted project path %s",
    async (id) => {
      const { service } = await setup();
      expect(await service.execute({ kind: "open", id })).toMatchObject({
        ok: false,
        code: "INVALID_INPUT",
      });
    },
  );
  it("rejects symlinked project files", async () => {
    const { root, service } = await setup();
    const p = projectOf(await service.execute({ kind: "demo" }));
    const target = path.join(root, "elsewhere");
    await fs.rename(path.join(root, p.id + ".json"), target);
    await fs.symlink(target, path.join(root, p.id + ".json"));
    expect((await service.execute({ kind: "open", id: p.id })).ok).toBe(false);
  });
  it("rejects file paths, unsupported files and invalid base64 at the boundary", async () => {
    const { service } = await setup();
    for (const [filename, content] of [
      ["../a.yaml", "e30="],
      ["a.exe", "e30="],
      ["a.yaml", "!!invalid"],
    ])
      expect(
        (
          await service.execute({
            kind: "import",
            name: "bad",
            filename,
            content,
          })
        ).ok,
      ).toBe(false);
  });
  it("separates project models and review state", async () => {
    const { service, store } = await setup();
    const first = projectOf(await service.execute({ kind: "demo" }));
    const second = projectOf(await service.execute({ kind: "demo" }));
    await store.update(first.id, 0, (p) => ({
      ...p,
      name: "only first",
      reviewedTermIds: [p.model.semantic_layer.terms[0].id],
    }));
    expect(await store.open(second.id)).toEqual(second);
  });
});

describe("Actual local HTTP preview transport", () => {
  it("serves built UI, requires same origin session, and persists through restart", async () => {
    const dataDirectory = await temporary();
    const preview = await startPreview({
      dataDirectory,
      staticDirectory: path.resolve("dist-v10"),
      port: 0,
    });
    closers.push(preview.close);
    const page = await fetch(preview.url + "/");
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("语义工作台");
    expect(page.headers.get("content-security-policy")).toContain(
      "frame-ancestors 'none'",
    );
    const cookie = page.headers.get("set-cookie").split(";")[0];
    const send = (body, origin = preview.url, session = cookie) =>
      fetch(preview.url + "/api/execute", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: origin,
          Cookie: session,
        },
        body: JSON.stringify(body),
      });
    expect((await send({ kind: "list" }, "https://evil.invalid")).status).toBe(
      403,
    );
    expect((await send({ kind: "list" }, preview.url, "")).status).toBe(403);
    expect((await fetch(preview.url + "/api/execute")).status).toBe(404);
    const created = projectOf(
      await (await send({ kind: "create", name: "HTTP项目" })).json(),
    );
    const reopened = new DesktopService(new ProjectStore(dataDirectory));
    expect(
      projectOf(await reopened.execute({ kind: "open", id: created.id })).name,
    ).toBe("HTTP项目");
    expect((await fetch(preview.url + "/package.json")).status).toBe(404);
  });
  it("returns structured validation errors instead of executing unknown commands", async () => {
    const preview = await startPreview({
      dataDirectory: await temporary(),
      staticDirectory: path.resolve("dist-v10"),
      port: 0,
    });
    closers.push(preview.close);
    const response = await fetch(preview.url);
    const cookie = response.headers.get("set-cookie").split(";")[0];
    const sent = await fetch(preview.url + "/api/execute", {
      method: "POST",
      headers: {
        Origin: preview.url,
        Cookie: cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ kind: "exec", command: "touch /tmp/forbidden" }),
    });
    expect(await sent.json()).toMatchObject({
      ok: false,
      code: "INVALID_INPUT",
    });
  });
});

describe("GUI feedback regression boundaries", () => {
  it("serves the favicon without missing-file responses", async () => {
    const root = await temporary();
    const preview = await startPreview({
      port: 0,
      dataDirectory: root,
      staticDirectory: path.resolve("dist-v10"),
    });
    closers.push(() => preview.close());
    for (const file of ["/favicon.png", "/favicon.ico"]) {
      const response = await fetch(preview.url + file);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toMatch(/^image\//);
      expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(32);
    }
  });
});
