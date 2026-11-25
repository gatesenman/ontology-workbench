import { z } from "zod";
import { mappingStateSchema,emptyMapping } from "./mapping/state.js";

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_MODEL_BYTES = 4 * 1024 * 1024;
const id = z.string().trim().min(1).max(512);
const label = z.string().max(512).default("");
const description = z.string().max(20_000).default("");
const ids = z.array(id).max(20_000).default([]);
const column = z
  .object({
    id,
    name: label,
    description,
    type: label,
    sample_values: z.array(z.json()).max(1000).default([]),
    is_nullable: z.boolean().default(true),
    is_unique: z.boolean().default(false),
  })
  .strict();
const table = z
  .object({
    id,
    name: label,
    description,
    pk: ids,
    type: label,
    columns: z.array(column).max(20_000).default([]),
  })
  .strict();
const schema = z
  .object({
    id,
    name: label,
    database_name: label,
    tables: z.array(table).max(1000).default([]),
  })
  .strict();
const database = z
  .object({ id, dialect: label, schemas: z.array(schema).max(100).default([]) })
  .strict();
const attribute = z
  .object({
    id,
    name: label,
    description,
    column_id: z.string().max(512).default(""),
  })
  .strict();
const term = z
  .object({
    id,
    name: label,
    description,
    represents: ids,
    columns_attributes: z.array(attribute).max(20_000).default([]),
  })
  .strict();
const sqlAttribute = z
  .object({
    id,
    name: label,
    description,
    sql: z.string().max(100_000).default(""),
    sql_column_is: ids,
    term_id: z.string().max(512).default(""),
  })
  .strict();
const analysis = sqlAttribute.omit({ term_id: true });
const key = z.object({ id, name: label, column_ids: ids }).strict();
export const modelSchema = z
  .object({
    data_layer: z
      .object({
        databases: z.array(database).max(100).default([]),
        foreign_keys: z
          .array(
            z.object({ source_column_id: id, target_column_id: id }).strict(),
          )
          .max(20_000)
          .default([]),
        joins: z
          .array(
            z
              .object({
                source_table_id: id,
                target_table_id: id,
                join_columns: z
                  .array(z.record(z.string(), z.string()))
                  .max(1000)
                  .default([]),
              })
              .strict(),
          )
          .max(20_000)
          .default([]),
      })
      .strict(),
    semantic_layer: z
      .object({
        terms: z.array(term).max(10_000).default([]),
        concepts: z
          .array(
            z
              .object({
                id,
                name: label,
                description,
                term_ids: ids,
                keys: z.array(key).max(10_000).default([]),
              })
              .strict(),
          )
          .max(10_000)
          .default([]),
        semantic_fks: z
          .array(
            z
              .object({
                column_id: id,
                concept_key_id: z.string().max(512).default(""),
                column_attribute_id: z.string().max(512).default(""),
                use_in_join_paths: z.boolean().default(true),
              })
              .strict(),
          )
          .max(20_000)
          .default([]),
        sql_attributes: z
          .object({
            manual: z.array(sqlAttribute).max(10_000).default([]),
            table: z.array(sqlAttribute).max(10_000).default([]),
            sql: z.array(sqlAttribute).max(10_000).default([]),
            bridge_table: z.array(sqlAttribute).max(10_000).default([]),
          })
          .strict()
          .default({ manual: [], table: [], sql: [], bridge_table: [] }),
        custom_analyses: z.array(analysis).max(10_000).default([]),
      })
      .strict(),
    zones: z
      .array(z.record(z.string(), z.string().max(2000)))
      .max(1000)
      .default([]),
  })
  .strict();
export type Model = z.infer<typeof modelSchema>;
export type Term = Model["semantic_layer"]["terms"][number];
export type Table =
  Model["data_layer"]["databases"][number]["schemas"][number]["tables"][number];

export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}
export function tablesOf(model: Model): Table[] {
  return model.data_layer.databases.flatMap((db) =>
    db.schemas.flatMap((s) => s.tables),
  );
}
export function validateModel(input: unknown): Model {
  const parsed = modelSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new AppError(
      "INVALID_MODEL",
      `不是受支持的 Auto Ontology 原生模型。位置：${issue?.path.join(".") || "根节点"}。不支持的字段不会被静默丢弃。`,
    );
  }
  const model = parsed.data;
  const tables = tablesOf(model);
  const columns = tables.flatMap((t) => t.columns);
  const terms = model.semantic_layer.terms;
  const attrs = terms.flatMap((t) => t.columns_attributes);
  if (tables.length > 1000 || columns.length > 20_000)
    throw new AppError("LIMIT", "超过 1000 张表或 20000 个字段的本版限制。");
  const unique = (values: string[], kind: string): Set<string> => {
    if (new Set(values).size !== values.length)
      throw new AppError("DUPLICATE_ID", `${kind}的 ID 重复。`);
    return new Set(values);
  };
  unique(
    model.data_layer.databases.map((d) => d.id),
    "数据库",
  );
  unique(
    model.data_layer.databases.flatMap((d) => d.schemas.map((s) => s.id)),
    "Schema",
  );
  const tableIds = unique(
    tables.map((t) => t.id),
    "表",
  );
  const columnIds = unique(
    columns.map((c) => c.id),
    "字段",
  );
  const termIds = unique(
    terms.map((t) => t.id),
    "术语",
  );
  const attrIds = unique(
    attrs.map((a) => a.id),
    "属性",
  );
  unique(
    model.semantic_layer.concepts.map((c) => c.id),
    "概念",
  );
  const keys = unique(
    model.semantic_layer.concepts.flatMap((c) => c.keys.map((k) => k.id)),
    "概念键",
  );
  const sqlAttrs = Object.values(model.semantic_layer.sql_attributes).flat();
  unique(
    sqlAttrs.map((a) => a.id),
    "SQL 属性",
  );
  unique(
    model.semantic_layer.custom_analyses.map((a) => a.id),
    "分析",
  );
  const check = (value: string, set: Set<string>) => {
    if (!set.has(value))
      throw new AppError(
        "DANGLING_REFERENCE",
        `存在无效引用：${value.slice(0, 80)}`,
      );
  };
  for (const t of tables) {
    const own = new Set(t.columns.map((c) => c.name));
    t.pk.forEach((c) => check(c, own));
  }
  for (const fk of model.data_layer.foreign_keys) {
    check(fk.source_column_id, columnIds);
    check(fk.target_column_id, columnIds);
  }
  for (const join of model.data_layer.joins) {
    check(join.source_table_id, tableIds);
    check(join.target_table_id, tableIds);
    const a=tables.find(t=>t.id===join.source_table_id),b=tables.find(t=>t.id===join.target_table_id);
    for(const pair of join.join_columns){
      if(!a?.columns.some(c=>c.name===pair.source)||!b?.columns.some(c=>c.name===pair.target))throw new AppError("INVALID_REFERENCE","Join列不存在；不接受删除后悬空的映射。");
    }
  }
  for (const t of terms) {
    t.represents.forEach((x) => check(x, tableIds));
    t.columns_attributes.forEach((a) => {
      if (a.column_id) check(a.column_id, columnIds);
    });
  }
  for (const c of model.semantic_layer.concepts) {
    c.term_ids.forEach((x) => check(x, termIds));
    c.keys.forEach((k) => k.column_ids.forEach((x) => check(x, columnIds)));
  }
  for (const fk of model.semantic_layer.semantic_fks) {
    check(fk.column_id, columnIds);
    if (fk.concept_key_id) check(fk.concept_key_id, keys);
    if (fk.column_attribute_id) check(fk.column_attribute_id, attrIds);
  }
  for (const a of sqlAttrs) {
    if (a.term_id) check(a.term_id, termIds);
    a.sql_column_is.forEach((x) => check(x, columnIds));
  }
  for (const a of model.semantic_layer.custom_analyses)
    a.sql_column_is.forEach((x) => check(x, columnIds));
  return model;
}
export const projectSchema = z
  .object({
    id: z.uuid(),
    name: z.string().trim().min(1).max(80),
    revision: z.number().int().nonnegative(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    source: z.enum(["empty", "sqlite", "native", "demo", "ai"]),
    sourceName: z.string().max(256),
    warnings: z.array(z.string().max(1000)).max(100),
    model: modelSchema,
    reviewedTermIds: z.array(id).max(10_000),
    mapping: mappingStateSchema.default(emptyMapping),
  })
  .strict();
export type Project = z.infer<typeof projectSchema>;
export type ProjectSummary = Omit<Project, "model" | "reviewedTermIds" | "mapping"> & {
  tableCount: number;
  termCount: number;
  reviewedCount: number;
};
export function summarize(p: Project): ProjectSummary {
  const { model, reviewedTermIds, mapping: _mapping, ...summary } = p;
  return {
    ...summary,
    tableCount: tablesOf(model).length,
    termCount: model.semantic_layer.terms.length,
    reviewedCount: reviewedTermIds.length,
  };
}
export function emptyModel(): Model {
  return validateModel({ data_layer: {}, semantic_layer: {} });
}

export function validateProject(p:Project):void {
  validateModel(p.model);
  const ids=new Set(p.model.semantic_layer.terms.map(t=>t.id));
  if(new Set(p.reviewedTermIds).size!==p.reviewedTermIds.length||p.reviewedTermIds.some(id=>!ids.has(id)))throw new AppError("INVALID_REFERENCE","术语审核记录引用不存在的对象。");
  const tables=new Map(tablesOf(p.model).map(t=>[t.id,t]));
  for(const k of p.mapping.declaredKeys){const t=tables.get(k.tableId);if(!t||new Set(k.columnIds).size!==k.columnIds.length||k.columnIds.some(id=>!t.columns.some(c=>c.id===id)))throw new AppError("INVALID_REFERENCE","声明唯一键含孤立列、重复列或跨表列。");}
}
