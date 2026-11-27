import { safeDownloadName } from "../filenames.js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AppError, projectSchema, validateModel, validateProject, MAX_FILE_BYTES } from "../model.js";
import type { Project } from "../model.js";
import type { ProjectStore } from "../store.js";
import { exportNative } from "../interchange.js";
import type { Command, Reply } from "../protocol.js";
import type { Proposal, MappingState } from "./state.js";
import { fingerprint, keysOf, locationMap, planMappings, sameColumns, sameKey, stable } from "./planner.js";
const event = (p: Project, action: MappingState["history"][number]["action"], proposalId: string, detail: string) => {
    p.mapping.history.push({ at: new Date().toISOString(), action, proposalId, detail });
    if (p.mapping.history.length > 2000) {
        p.mapping.history.shift();
        p.mapping.historyTruncated++;
    }
};
const fail = (message: string): never => { throw new AppError("MAPPING_REFERENCE", message); };
function conceptFor(p: Project, termId: string) {
    const list = p.model.semantic_layer.concepts.filter(c => c.term_ids.includes(termId));
    if (list.length !== 1)
        return fail("请先审核并接受唯一的单成员Concept，再处理关系/合并。");
    return list[0] ?? fail("Concept不存在。");
}
function apply(p: Project, s: Proposal) {
    const terms = s.termIds.map(id => p.model.semantic_layer.terms.find(t => t.id === id));
    if (terms.some(t => !t || !p.reviewedTermIds.includes(t.id)))
        fail("端点术语不再存在或尚未审核。");
    const loc = locationMap(p.model);
    if (s.kind === "concept") {
        const term = terms[0], table = loc.get(s.tableIds[0] ?? "")?.table;
        if (!term || !table)
            fail("来源表或术语不存在。");
        if (!term || !table)
            return;
        const matches = p.model.semantic_layer.concepts.filter(c => c.term_ids.includes(term.id));
        if (matches.length > 1)
            fail("术语已关联多个Concept，请先检查原模型。");
        let c = matches[0];
        if (!c) {
            const id = stable("concept", term.id);
            if (p.model.semantic_layer.concepts.some(x => x.id === id))
                fail("稳定ID冲突，未覆盖已有Concept。");
            c = { id, name: term.name, description: term.description, term_ids: [term.id], keys: [] };
            p.model.semantic_layer.concepts.push(c);
        }
        for (const cols of keysOf(p, table))
            if (!c.keys.some(k => sameColumns(k.column_ids, cols)))
                c.keys.push({ id: stable("concept-key", c.id, cols), name: cols.map(id => table.columns.find(x => x.id === id)?.name ?? id).join(" + "), column_ids: cols });
    }
    else if (s.kind === "relation") {
        const target = conceptFor(p, s.termIds[1] ?? "");
        const key = target.keys.find(k => sameKey(k.column_ids, s.pairs.map(c => c.target)));
        if (!key)
            fail("请先接受目标Concept的完整键；不能把复合键截成单列。");
        if (!key)
            return;
        s.ownedEdges = [];
        for (const pair of s.pairs) {
            if (!p.model.data_layer.foreign_keys.some(f => f.source_column_id === pair.source && f.target_column_id === pair.target))
                fail("声明FK来源已失效。");
            const attr = terms[1]?.columns_attributes.find(a => a.column_id === pair.target);
            if (!attr)
                fail("目标术语缺少对应字段属性。");
            if (!attr)
                return;
            if (!p.model.semantic_layer.semantic_fks.some(f => f.column_id === pair.source && f.concept_key_id === key.id && f.column_attribute_id === attr.id)) {
                p.model.semantic_layer.semantic_fks.push({ column_id: pair.source, concept_key_id: key.id, column_attribute_id: attr.id, use_in_join_paths: true });
                s.ownedEdges.push(JSON.stringify([pair.source, key.id, attr.id]));
            }
        }
    }
    else {
        const source = conceptFor(p, s.termIds[0] ?? ""), target = conceptFor(p, s.termIds[1] ?? "");
        if (source.id === target.id)
            return;
        const allTerms = [...new Set([...source.term_ids, ...target.term_ids])];
        const locations = allTerms.flatMap(id => p.model.semantic_layer.terms.find(t => t.id === id)?.represents.map(t => loc.get(t)) ?? []);
        const scopes = new Set(locations.map(l => l ? JSON.stringify([l.db, l.schema, /^(old|new)_/i.exec(l.table.name)?.[1]?.toLowerCase() ?? "current"]) : "missing"));
        if (scopes.size !== 1 || locations.some(l => !l))
            fail("禁止跨database/schema/OLD-NEW族合并Concept。");
        target.term_ids = allTerms;
        target.keys.push(...source.keys);
        p.model.semantic_layer.concepts = p.model.semantic_layer.concepts.filter(c => c.id !== source.id);
    }
    validateModel(p.model);
}
export const backupSchema = z.object({ format: z.literal("ontology-workbench-project"), version: z.literal(1), project: projectSchema }).strict();
export function parseBackup(content: string): Project {
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(content) || content.length % 4 !== 0)
        throw new AppError("INVALID_ENCODING", "备份编码无效。");
    const bytes = Buffer.from(content, "base64");
    if (bytes.length > MAX_FILE_BYTES)
        throw new AppError("FILE_TOO_LARGE", "备份不能超过20MiB。");
    try {
        const p = backupSchema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))).project;
        validateProject(p);
        if (p.reviewedTermIds.some(id => !p.model.semantic_layer.terms.some(t => t.id === id)))
            throw Error("orphan review");
        if (p.mapping.job.status === "running") {
            p.mapping.job = { ...p.mapping.job, status: "interrupted", message: "导入备份中的未完成任务未恢复，模型没有部分提交。" };
            event(p, "interrupted", "", "导入未完成任务，需重新扫描。");
        }
        return p;
    }
    catch {
        throw new AppError("INVALID_BACKUP", "工作台备份无效、版本不支持或引用孤立，未覆盖任何项目。");
    }
}
export class MappingEngine {
    private initTask: Promise<void> | undefined;
    private jobs = new Map<string, {
        controller: AbortController;
        done: Promise<void>;
    }>();
    constructor(private store: ProjectStore) { }
    init() { return this.initTask ??= this.recover(); }
    private async recover() { for (const s of (await this.store.list()).projects) {
        const p = await this.store.open(s.id);
        if (p.mapping.job.status === "running")
            await this.store.update(p.id, p.revision, c => { if (c.mapping.job.status === "running") {
                c.mapping.job = { ...c.mapping.job, status: "interrupted", message: "上次任务被中断；未发布部分候选，可重新扫描。" };
                event(c, "interrupted", "", "恢复未完成任务标记。原生模型未改变。");
            } return c; });
    } }
    async execute(c: Command): Promise<Reply> {
        await this.init();
        if (c.kind === "mapping.get")
            return { kind: "project", project: await this.store.open(c.id) };
        if (c.kind === "project.backup") {
            const p = await this.store.open(c.id), safe = structuredClone(p);
            let excluded = 0;
            for (const d of safe.model.data_layer.databases)
                for (const s of d.schemas)
                    for (const t of s.tables)
                        for (const col of t.columns) {
                            excluded += col.sample_values.length;
                            col.sample_values = [];
                        }
            const text = JSON.stringify({ format: "ontology-workbench-project", version: 1, project: safe }, null, 2);
            if (Buffer.byteLength(text) > MAX_FILE_BYTES)
                throw new AppError("EXPORT_LIMIT", "项目备份超过20MiB，请拆分项目。");
            return { kind: "export", filename: safeDownloadName(p.name, `workbench-${p.id.slice(0, 8)}`, "owproject"), text, excludedSampleValues: excluded };
        }
        if (c.kind === "mapping.start") {
            if (this.jobs.has(c.id))
                throw new AppError("MAPPING_BUSY", "该项目候选任务仍在运行。");
            const jobId = randomUUID();
            const p = await this.store.update(c.id, c.revision, p => { p.mapping.job = { status: "running", id: jobId, message: "正在构建元数据候选，未访问模型/业务行。" }; event(p, "scan", "", "开始扫描已审核术语及声明FK。数据完整性未验证。"); return p; });
            const controller = new AbortController();
            const done = this.build(p, jobId, controller.signal);
            this.jobs.set(p.id, { controller, done });
            void done.finally(() => this.jobs.delete(p.id));
            return { kind: "project", project: p };
        }
        if (c.kind === "mapping.cancel") {
            const j = this.jobs.get(c.id);
            if (j) {
                j.controller.abort();
                await j.done;
            }
            return { kind: "project", project: await this.store.open(c.id) };
        }
        if (c.kind === "mapping.decide") {
            if (c.decision === "accept") {
                const snapshot = await this.store.open(c.id);
                if (snapshot.revision !== c.revision)
                    throw new AppError("CONFLICT", "项目已变化，请重新打开。");
                const supplied = snapshot.mapping.proposals.find(p => p.id === c.proposalId);
                const canonical = (await planMappings(snapshot, new AbortController().signal)).proposals.find(p => p.id === c.proposalId);
                const shape = (p: Proposal) => JSON.stringify([p.id, p.kind, p.termIds, p.tableIds, p.columnIds, p.pairs]);
                if (!supplied || !canonical || shape(supplied) !== shape(canonical))
                    throw new AppError("MAPPING_STALE", "候选与当前声明来源不符，请重新扫描。备份历史不是可信授权。");
            }
            const project = await this.store.update(c.id, c.revision, p => {
                if (p.mapping.job.status === "running")
                    throw new AppError("MAPPING_BUSY", "请先取消或等待扫描完成。");
                if (p.mapping.fingerprint !== fingerprint(p))
                    throw new AppError("MAPPING_STALE", "来源结构或术语审核已变化，请重新扫描，未应用候选。");
                const s = p.mapping.proposals.find(s => s.id === c.proposalId);
                if (!s || s.status !== "pending")
                    throw new AppError("MAPPING_STATE", "候选不存在或已经处理。");
                if (c.decision === "accept") {
                    if (!c.confirmUnverified)
                        throw new AppError("CONSENT_REQUIRED", "接受前须确认这是元数据证据，不代表数据完整性/同实体已验证。");
                    apply(p, s);
                    s.status = "accepted";
                }
                else
                    s.status = "rejected";
                event(p, c.decision, s.id, `${s.name}；${c.decision === "accept" ? "用户明确接受，未执行行验证" : "用户拒绝，原模型未改变"}`);
                return p;
            });
            return { kind: "project", project };
        }
        if (c.kind === "mapping.retract") {
            const project = await this.store.update(c.id, c.revision, p => {
                const s = p.mapping.proposals.find(s => s.id === c.proposalId);
                if (!s || s.kind !== "relation" || s.status !== "accepted")
                    throw new AppError("MAPPING_STATE", "只能撤回已接受的关系候选。");
                const owned = new Set(s.ownedEdges ?? []);
                p.model.semantic_layer.semantic_fks = p.model.semantic_layer.semantic_fks.filter(f => !owned.has(JSON.stringify([f.column_id, f.concept_key_id, f.column_attribute_id])));
                s.status = "removed";
                event(p, "remove", s.id, "撤回本候选新增的语义关系，保留原有模型关系及声明FK。");
                return p;
            });
            return { kind: "project", project };
        }
        if (c.kind === "mapping.remove") {
            const project = await this.store.update(c.id, c.revision, p => {
                const concept = p.model.semantic_layer.concepts.find(x => x.id === c.conceptId);
                if (!concept)
                    fail("对象已不存在。");
                if (!concept)
                    return p;
                const keys = new Set(concept.keys.map(k => k.id));
                if (p.model.semantic_layer.semantic_fks.some(f => keys.has(f.concept_key_id)))
                    throw new AppError("REFERENCE_IN_USE", "该Concept键仍被关系引用，已阻止删除以避免孤儿引用。");
                p.model.semantic_layer.concepts = p.model.semantic_layer.concepts.filter(x => x.id !== concept.id);
                for (const s of p.mapping.proposals)
                    if (s.kind === "concept" && s.termIds.some(t => concept.term_ids.includes(t)) && s.status === "accepted")
                        s.status = "removed";
                event(p, "remove", concept.id, `删除Concept ${concept.name}；没有删除术语。`);
                return p;
            });
            return { kind: "project", project };
        }
        if (c.kind === "mapping.preview") {
            const p = await this.store.open(c.id), s = p.mapping.proposals.find(x => x.id === c.proposalId);
            if (!s || s.kind !== "relation" || s.status !== "accepted")
                throw new AppError("MAPPING_STATE", "只预览已接受的声明FK关系。");
            if (p.mapping.fingerprint !== fingerprint(p))
                throw new AppError("MAPPING_STALE", "来源已变化，请重新扫描审核。");
            const loc = locationMap(p.model), a = loc.get(s.tableIds[0] ?? ""), b = loc.get(s.tableIds[1] ?? "");
            if (!a || !b || a.db !== b.db)
                fail("跨数据库计划尚不支持。");
            if (!a || !b)
                return fail("来源不存在。");
            const q = (s: string) => `"${s.replaceAll('"', '""')}"`;
            const on = s.pairs.map(pair => { const x = a.table.columns.find(c => c.id === pair.source), y = b.table.columns.find(c => c.id === pair.target); if (!x || !y)
                return fail("列引用失效。"); return `s.${q(x.name)} = t.${q(y.name)}`; });
            return { kind: "mapping.preview", executed: false, sql: `SELECT s.*, t.*\nFROM ${q(a.schemaName)}.${q(a.table.name)} AS s\nJOIN ${q(b.schemaName)}.${q(b.table.name)} AS t\n  ON ${on.join(" AND ")}\nLIMIT 100;`, warnings: ["仅查询计划预览，未执行SQL，未读取业务行。", "声明FK不保证实际行完整性；NULL、重复键可能改变结果。", "预览SQL须匹配实际连接方言；本轮不提供任意SQL执行。"] };
        }
        throw new AppError("INVALID_INPUT", "不支持的映射命令。");
    }
    private async build(p: Project, jobId: string, signal: AbortSignal) {
        try {
            const result = await planMappings(p, signal);
            if (signal.aborted)
                throw new AppError("MAPPING_CANCELLED", "已取消。");
            await this.store.update(p.id, p.revision, c => {
                if (signal.aborted)
                    throw new AppError("MAPPING_CANCELLED", "已取消。");
                const fp = fingerprint(c), same = c.mapping.fingerprint === fp, old = new Map(c.mapping.proposals.map(s => [s.id, s]));
                c.mapping.proposals = result.proposals.map(s => { const prev = old.get(s.id); return same && prev ? prev : s; });
                const ids = new Set(c.mapping.proposals.map(s => s.id));
                c.mapping.proposals.push(...p.mapping.proposals.filter(s => s.status !== "pending" && !ids.has(s.id)));
                if (c.mapping.proposals.length > 30000)
                    throw new AppError("LIMIT", "累计候选超过限制，请使用项目备份归档。");
                c.mapping.warnings = result.warnings;
                c.mapping.fingerprint = fp;
                c.mapping.job = { status: "completed", id: jobId, message: "候选构建完成；尚未接受的候选没有写入原生模型。" };
                return c;
            });
        }
        catch (e) {
            try {
                const current = await this.store.open(p.id);
                await this.store.update(p.id, current.revision, c => {
                    if (c.mapping.job.status !== "running" || c.mapping.job.id !== jobId)
                        return c;
                    const cancelled = signal.aborted;
                    c.mapping.job = { status: cancelled ? "cancelled" : "failed", id: jobId, message: cancelled ? "已取消，未提交部分候选。" : e instanceof AppError ? e.message : "候选构建失败，原生模型未改变。" };
                    event(c, cancelled ? "cancel" : "failed", "", c.mapping.job.message);
                    return c;
                });
            }
            catch { /* Durable running marker is recovered on next startup if storage failed. */ }
        }
    }
    async shutdown() { for (const j of this.jobs.values())
        j.controller.abort(); await Promise.all([...this.jobs.values()].map(j => j.done)); }
}
