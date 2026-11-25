import type { Model } from "../core/model.js";

export function columnLabels(model: Model): ReadonlyMap<string, string> {
  const result = new Map<string, string>();
  for (const database of model.data_layer.databases) {
    for (const schema of database.schemas) {
      for (const table of schema.tables) {
        for (const column of table.columns) {
          result.set(column.id, [
            schema.name.trim() ? schema.name : "〈未命名schema〉",
            table.name.trim() ? table.name : "〈未命名表〉",
            column.name.trim() ? column.name : "〈未命名列〉",
          ].join("."));
        }
      }
    }
  }
  return result;
}
export function columnLabel(labels: ReadonlyMap<string, string>, id: string): string {
  return labels.get(id) ?? "未解析列（元数据缺失，请查看内部 ID 诊断）";
}
