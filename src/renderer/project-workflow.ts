import type { Project } from "../core/model.js";

export function projectWorkflow(project: Project) {
  const total = project.model.semantic_layer.terms.length;
  const reviewed = project.reviewedTermIds.length;
  const pendingObjects = project.mapping.proposals.filter(p => p.status === "pending" && p.kind !== "relation").length;
  const pendingRelations = project.mapping.proposals.filter(p => p.status === "pending" && p.kind === "relation").length;
  const next = !project.model.data_layer.databases.some(d => d.schemas.some(s => s.tables.length))
    ? { view: "catalog", label: "导入数据结构" } as const
    : !total || reviewed < total
      ? { view: "terms", label: "审核本体术语" } as const
      : project.mapping.job.status !== "completed" || pendingObjects > 0
        ? { view: "advanced", label: "核对业务对象" } as const
        : pendingRelations > 0
          ? { view: "relations", label: "审核关系候选" } as const
          : { view: "delivery", label: "检查并导出交付" } as const;
  return { total, reviewed, pendingObjects, pendingRelations, next };
}
