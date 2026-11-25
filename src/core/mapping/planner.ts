import { createHash } from "node:crypto";
import { setImmediate } from "node:timers/promises";
import { AppError, tablesOf } from "../model.js";
import type { Project, Model, Table, Term } from "../model.js";
import type { Proposal } from "./state.js";
export const stable = (kind: string, ...parts: unknown[]) => `${kind}_${createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 24)}`;
export const fingerprint = (p: Project) => stable("source", p.model.data_layer, p.model.semantic_layer.terms, p.reviewedTermIds.slice().sort(), p.mapping.declaredKeys);
export const locationMap = (model: Model) => new Map(model.data_layer.databases.flatMap(d => d.schemas.flatMap(s => s.tables.map(t => [t.id, { db: d.id, schema: s.id, schemaName: s.name, table: t }] as const))));
export function keysOf(p: Project, t: Table): string[][] {
    const pk = t.pk.map(n => t.columns.find(c => c.name === n)?.id);
    const groups: string[][] = [];
    if (pk.length && pk.every(c => c !== undefined))
        groups.push(pk.flatMap(c => c ? [c] : []));
    for (const c of t.columns)
        if (c.is_unique)
            groups.push([c.id]);
    for (const k of p.mapping.declaredKeys)
        if (k.tableId === t.id && k.columnIds.every(id => t.columns.some(c => c.id === id)))
            groups.push(k.columnIds);
    const seen = new Set<string>();
    return groups.filter(g => { const k = JSON.stringify(g); if (seen.has(k))
        return false; seen.add(k); return true; });
}
export const sameColumns = (a: string[], b: string[]) => a.length === b.length && a.every((c, i) => c === b[i]);
export const sameKey=(a:string[],b:string[])=>a.length===b.length&&new Set(a).size===a.length&&new Set(b).size===b.length&&a.every(x=>b.includes(x));
const family = (t: Table) => /^(old|new)_/i.exec(t.name)?.[1]?.toLowerCase() ?? "current";
export async function planMappings(p: Project, signal: AbortSignal): Promise<{
    proposals: Proposal[];
    warnings: string[];
}> {
    const tables = tablesOf(p.model), loc = locationMap(p.model), byColumn = new Map(tables.flatMap(t => t.columns.map(c => [c.id, t] as const)));
    const reviewed = new Set(p.reviewedTermIds), termByTable = new Map<string, Term[]>(), proposals: Proposal[] = [], warnings: string[] = [];
    const warn = (m: string) => { if (warnings.length < 100 && !warnings.includes(m))
        warnings.push(m); };
    const tick = async () => { await setImmediate(); if (signal.aborted)
        throw new AppError("MAPPING_CANCELLED", "已取消候选构建，原生模型未改变。"); };
    let count = 0;
    for (const term of p.model.semantic_layer.terms) {
        if (++count % 50 === 0)
            await tick();
        if (!reviewed.has(term.id))
            continue;
        if (term.represents.length !== 1) {
            warn("多表术语暂不自动建立单表Concept，请保留原有对象并手动分解。");
            continue;
        }
        const tableId = term.represents[0];
        if (!tableId)
            continue;
        const arr = termByTable.get(tableId) ?? [];
        arr.push(term);
        termByTable.set(tableId, arr);
        const table = loc.get(tableId)?.table;
        if (!table)
            continue;
        const existing = p.model.semantic_layer.concepts.filter(c => c.term_ids.includes(term.id));
        if (existing.length > 1) {
            warn("同一术语属于多个Concept，已跳过自动补键。");
            continue;
        }
        const keys = keysOf(p, table);
        if (existing[0] && keys.every(k => existing[0]?.keys.some(x => sameColumns(x.column_ids, k))))
            continue;
        proposals.push({ id: stable("concept-proposal", term.id), kind: "concept", name: term.name, status: "pending", termIds: [term.id], tableIds: [tableId], columnIds: keys.flat(), pairs: [], evidence: ["来自已审核术语；仅建立单成员Concept或补充声明键，不合并实体。", "主键/唯一键来自导入元数据；没有验证业务行或数据完整性。"] });
    }
    const declared = new Set(p.model.data_layer.foreign_keys.map(f => JSON.stringify([f.source_column_id, f.target_column_id]))), consumed = new Set<string>();
    const groups: {
        source: Table;
        target: Table;
        pairs: {
            source: string;
            target: string;
        }[];
    }[] = [];
    for (const j of p.model.data_layer.joins) {
        if (++count % 50 === 0)
            await tick();
        const source = loc.get(j.source_table_id)?.table, target = loc.get(j.target_table_id)?.table;
        if (!source || !target)
            continue;
        const pairs = j.join_columns.map(c => ({ source: source.columns.find(x => x.name === c.source)?.id, target: target.columns.find(x => x.name === c.target)?.id }));
        if (!pairs.length || pairs.some(c => !c.source || !c.target || !declared.has(JSON.stringify([c.source, c.target])))) {
            warn("一个join缺少完整声明FK证据，未推断其分组。");
            continue;
        }
        const complete = pairs.flatMap(c => c.source && c.target ? [{ source: c.source, target: c.target }] : []);
        complete.forEach(c => consumed.add(JSON.stringify([c.source, c.target])));
        groups.push({ source, target, pairs: complete });
    }
    for (const f of p.model.data_layer.foreign_keys) {
        if (++count % 50 === 0)
            await tick();
        if (consumed.has(JSON.stringify([f.source_column_id, f.target_column_id])))
            continue;
        const source = byColumn.get(f.source_column_id), target = byColumn.get(f.target_column_id);
        if (source && target && keysOf(p, target).some(k => sameColumns(k, [f.target_column_id])))
            groups.push({ source, target, pairs: [{ source: f.source_column_id, target: f.target_column_id }] });
        else
            warn("旧版摊平FK无法证明完整复合键或目标唯一键，未按单列猜测关系；请重导SQLite元数据。");
    }
    const seen = new Set<string>();
    for (const g of groups) {
        await tick();
        const a = loc.get(g.source.id), b = loc.get(g.target.id);
        if (!a || !b)
            continue;
        if (family(g.source) !== family(g.target) && (family(g.source) !== "current" || family(g.target) !== "current")) {
            warn("检测到跨OLD/NEW族声明FK，保留原始声明但不自动构造语义关系或Concept合并。");
            continue;
        }
        const from = termByTable.get(g.source.id), to = termByTable.get(g.target.id);
        if (from?.length !== 1 || to?.length !== 1) {
            warn("部分FK端点没有唯一已审核术语，待审核后重新扫描。");
            continue;
        }
        const st = from[0], tt = to[0];
        if (!st || !tt)
            continue;
        const targetCols = g.pairs.map(c => c.target);
        const existing = p.model.semantic_layer.concepts.filter(c => c.term_ids.includes(tt.id));
        if (!keysOf(p, g.target).some(k => sameKey(k, targetCols)) && !existing.some(c => c.keys.some(k => sameKey(k.column_ids, targetCols)))) {
            warn("声明FK目标缺少完整且有顺序的目标键，未拆分/猜测复合关系。");
            continue;
        }
        const id = stable("relation-proposal", g.source.id, g.target.id, g.pairs);
        if (seen.has(id))
            continue;
        seen.add(id);
        const name = `${a.schemaName}.${g.source.name} → ${b.schemaName}.${g.target.name}`;
        proposals.push({ id, kind: "relation", name, status: "pending", termIds: [st.id, tt.id], tableIds: [g.source.id, g.target.id], columnIds: [], pairs: g.pairs, evidence: ["来源：数据库/原生模型声明FK及完整列映射，不是按同名id推断。", `${g.pairs.length}列原子映射；目标唯一/概念键须完整保留。`, a.schema !== b.schema ? "跨schema的显式声明，按完整对象ID定位；不会因此合并Concept。" : "同schema声明。", "没有执行值包含、孤儿行检查或真实join；不代表数据完整性已通过。"] });
        const sourcePK = g.source.pk.map(n => g.source.columns.find(c => c.name === n)?.id), targetPK = g.target.pk.map(n => g.target.columns.find(c => c.name === n)?.id);
        if (a.schema === b.schema && a.db === b.db && g.source.id !== g.target.id && g.pairs.length === 1 && sourcePK.length === 1 && targetPK.length === 1 && g.pairs[0]?.source === sourcePK[0] && g.pairs[0]?.target === targetPK[0]) {
            proposals.push({ id: stable("merge-proposal", st.id, tt.id), kind: "merge", name: `候选同实体：${st.name} / ${tt.name}`, status: "pending", termIds: [st.id, tt.id], tableIds: [g.source.id, g.target.id], columnIds: [], pairs: g.pairs, evidence: ["仅因同schema单列主键之间有显式FK，提出人工判断候选。", "缺少双向值包含与join验证，也未得到可靠模型同实体判定。", "customer与customer_ext可由人确认；order与shipment不能因共享键就合并。", "接受表示您明确确认同一业务实体，不是软件验证通过。"] });
        }
    }
    if (proposals.length > 30000)
        throw new AppError("LIMIT", "候选超过30000条，请拆分项目。");
    await tick();
    return { proposals, warnings };
}
