import initSqlJs from "sql.js";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  AppError,
  MAX_FILE_BYTES,
  emptyModel,
  validateModel,
} from "./model.js";
import type { MappingState } from "./mapping/state.js";
import type { Model, Table } from "./model.js";
const require = createRequire(import.meta.url);
const stableId = (kind: string, ...parts: string[]) =>
  `${kind}_${createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 24)}`;
const foldIdentifier = (value: string) =>
  value.replace(/[A-Z]/g, (c) => c.toLowerCase());
const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
const cell = z.union([z.string(), z.number(), z.null()]);
const tableRow = z.object({ name: z.string(), type: z.string() });
const columnRow = z.object({
  name: z.string(),
  type: z.string(),
  notnull: z.number(),
  pk: z.number(),
  hidden: z.number().optional(),
});
const fkRow = z.object({
  id: z.number(),
  table: z.string(),
  from: z.string(),
  to: z.string().nullable(),
  seq: z.number(),
});

export async function importSqlite(
  bytes: Uint8Array,
  databaseName: string,
): Promise<{ model: Model; warnings: string[]; declaredKeys:MappingState["declaredKeys"] }> {
  if (bytes.length > MAX_FILE_BYTES)
    throw new AppError("FILE_TOO_LARGE", "SQLite 文件不能超过 20 MiB。");
  if (new TextDecoder().decode(bytes.slice(0, 16)) !== "SQLite format 3\0")
    throw new AppError("INVALID_SQLITE", "这不是有效的 SQLite 3 数据库文件。");
  const SQL = await initSqlJs({
    locateFile: () => require.resolve("sql.js/dist/sql-wasm.wasm"),
    useOldExtensionFunctions: false,
  });
  const db = new SQL.Database(bytes);
  try {
    db.run("PRAGMA query_only=ON");
    db.run("PRAGMA trusted_schema=OFF");
    const rows = (sql: string) => {
      const result = db.exec(sql)[0];
      return result
        ? result.values.map((values) =>
            Object.fromEntries(
              result.columns.map((key, i) => [key, cell.parse(values[i])]),
            ),
          )
        : [];
    };
    const sourceTables = rows(
      "SELECT name, type FROM sqlite_schema WHERE type IN ('table','view') AND name NOT GLOB 'sqlite_*' ORDER BY name",
    ).map((r) => tableRow.parse(r));
    if (!sourceTables.length)
      throw new AppError("EMPTY_SQLITE", "数据库没有可导入的用户表或视图。");
    if (sourceTables.length > 1000)
      throw new AppError("LIMIT", "本版最多导入 1000 张表。");
    let columnCount = 0;
    const tables: Table[] = sourceTables.map((source) => {
      const columns = rows(`PRAGMA table_xinfo(${quote(source.name)})`)
        .map((r) => columnRow.parse(r))
        .filter((c) => c.hidden !== 1);
      const primaryColumns = columns
        .filter((c) => c.pk > 0)
        .sort((a, b) => a.pk - b.pk);
      columnCount += columns.length;
      if (columnCount > 20_000)
        throw new AppError("LIMIT", "本版最多导入 20000 个字段。");
      return {
        id: stableId("table", databaseName, source.name),
        name: source.name,
        description: "",
        type: source.type === "view" ? "view" : "base table",
        pk: primaryColumns.map((c) => c.name),
        columns: columns.map((c) => ({
          id: stableId("column", databaseName, source.name, c.name),
          name: c.name,
          description: "",
          type: c.type || "TEXT",
          sample_values: [],
          is_nullable: c.notnull === 0,
          is_unique: primaryColumns.length === 1 && c.pk > 0,
        })),
      };
    });
    const declaredKeys:MappingState["declaredKeys"]=[];
    for (const table of tables) {
      for (const index of rows(`PRAGMA index_list(${quote(table.name)})`)) {
        if(index.unique!==1 || index.partial!==0 || typeof index.name!=="string")continue;
        const cols=rows(`PRAGMA index_info(${quote(index.name)})`).sort((a,b)=>Number(a.seqno)-Number(b.seqno)).map(c=>table.columns.find(x=>x.name===c.name));
        if(cols.length && cols.every(c=>c!==undefined)) {
          const columnIds=cols.flatMap(c=>c?[c.id]:[]);
          declaredKeys.push({tableId:table.id,columnIds,source:"sqlite-unique"});
          if(cols.length===1 && cols[0]) cols[0].is_unique=true;
        }
      }
    }
    const model = emptyModel();
    model.data_layer.databases = [
      {
        id: stableId("database", databaseName),
        dialect: "sqlite",
        schemas: [
          {
            id: stableId("schema", databaseName),
            name: "main",
            database_name: databaseName,
            tables,
          },
        ],
      },
    ];
    const catalog = new Map(
      tables.map((t) => [
        foldIdentifier(t.name),
        {
          table: t,
          columns: new Map(t.columns.map((c) => [foldIdentifier(c.name), c])),
        },
      ]),
    );
    let unresolved = 0;
    for (const table of tables) {
      const groups=new Map<number,z.infer<typeof fkRow>[]>();
      for(const fk of rows(`PRAGMA foreign_key_list(${quote(table.name)})`).map(r=>fkRow.parse(r))) {
        const group=groups.get(fk.id)??[]; group.push(fk);groups.set(fk.id,group);
      }
      for(const group of groups.values()) {
        const pairs=group.sort((a,b)=>a.seq-b.seq).map(fk=>{
          const target=catalog.get(foldIdentifier(fk.table));
          const from=table.columns.find(c=>foldIdentifier(c.name)===foldIdentifier(fk.from));
          const targetName=fk.to??target?.table.pk[fk.seq];
          const to=targetName===undefined?undefined:target?.columns.get(foldIdentifier(targetName));
          return from&&to&&target?{from,to,target:target.table}:null;
        });
        if(pairs.some(p=>p===null)){unresolved++;continue;}
        const complete=pairs.flatMap(p=>p?[p]:[]);const target=complete[0]?.target;
        if(!target)continue;
        for(const p of complete)model.data_layer.foreign_keys.push({source_column_id:p.from.id,target_column_id:p.to.id});
        model.data_layer.joins.push({source_table_id:table.id,target_table_id:target.id,join_columns:complete.map(p=>({source:p.from.name,target:p.to.name}))});
      }
    }
    // A deterministic editable scaffold, never represented as model-generated semantics.
    model.semantic_layer.terms = tables.map((table) => ({
      id: stableId("term", table.id),
      name: table.name,
      description: "",
      represents: [table.id],
      columns_attributes: table.columns.map((c) => ({
        id: stableId("attribute", c.id),
        name: c.name,
        description: "",
        column_id: c.id,
      })),
    }));
    return {
      model: validateModel(model),
      declaredKeys,
      warnings: [
        "只读取数据库结构，不读取业务行数据；术语为逐表规则映射草稿，不是 AI 生成。",
        ...(unresolved ? [`有 ${unresolved} 条外键无法解析，未导入。`] : []),
      ],
    };
  } finally {
    db.close();
  }
}
