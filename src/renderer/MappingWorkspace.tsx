import React, { useEffect, useMemo, useState } from "react";
import type { Project } from "../core/model.js";
import type { Command, Reply } from "../core/protocol.js";
import type { Proposal } from "../core/mapping/state.js";
import { execute } from "./bridge.js";
import { columnLabels, columnLabel } from "./column-labels.js";
import { Icon } from "./Icon.js";
import { phraseWrap } from "./phrase-wrap.js";
const kinds = { concept: "业务对象 / 标识键", relation: "声明外键关系", merge: "同实体候选" };
const states = { pending: "待审核", accepted: "已接受", rejected: "已拒绝", removed: "已撤回" };
export function MappingWorkspace({ project, mode, onChange, inspectorOpen = true, onToggleInspector }: {
    project: Project;
    mode: "objects" | "relations";
    onChange: (p: Project) => void;
    inspectorOpen?: boolean;
    onToggleInspector?: () => void;
}) {
    const [selected, setSelected] = useState(""), [filter, setFilter] = useState("all"), [page, setPage] = useState(0), [busy, setBusy] = useState(false), [confirmed, setConfirmed] = useState(false), [message, setMessage] = useState<{kind:"error"|"success";text:string}|null>(null), [sql, setSql] = useState("");
    const [showNative,setShowNative]=useState(false),[objectPage,setObjectPage]=useState(0);
    const objectPages=Math.max(1,Math.ceil(project.model.semantic_layer.concepts.length/40)),safeObjectPage=Math.min(objectPage,objectPages-1);
    const labels = useMemo(() => columnLabels(project.model), [project.model]);
    const running = project.mapping.job.status === "running";
    async function run(c: Command): Promise<Reply | null> { setBusy(true); setMessage(null); try {
        const r = await execute(c);
        if (!r.ok) {
            setMessage({kind:"error",text:`${r.message} [${r.code}]`});
            return null;
        }
        if (r.value.kind === "project")
            onChange(r.value.project);
        return r.value;
    }
    finally {
        setBusy(false);
    } }
    useEffect(() => { let mounted = true; const refresh = async () => { const r = await execute({ kind: "mapping.get", id: project.id }); if (mounted && r.ok && r.value.kind === "project" && r.value.project.revision !== project.revision)
        onChange(r.value.project); }; void refresh(); const timer = running ? setInterval(() => void refresh(), 300) : undefined; return () => { mounted = false; if (timer)
        clearInterval(timer); }; }, [project.id, project.revision, running]);
    const all = project.mapping.proposals.filter(p => mode === "relations" ? p.kind === "relation" : p.kind !== "relation"), filtered = all.filter(p => filter === "all" || p.status === filter), pages = Math.max(1, Math.ceil(filtered.length / 40)), safePage = Math.min(page, pages - 1), shown = filtered.slice(safePage * 40, (safePage + 1) * 40), item = all.find(p => p.id === selected);
    useEffect(() => { setConfirmed(false); setSql(""); }, [selected, project.revision]);
    async function decide(p: Proposal, decision: "accept" | "reject") { await run({ kind: "mapping.decide", id: project.id, revision: project.revision, proposalId: p.id, decision, confirmUnverified: confirmed }); }
    async function backup() { const r = await run({ kind: "project.backup", id: project.id }); if (r?.kind !== "export")
        return; const url = URL.createObjectURL(new Blob([r.text], { type: "application/json;charset=utf-8" })); const a = document.createElement("a"); a.href = url; a.download = r.filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); setMessage({kind:"success",text:"已请求保存工作台备份，包含审核历史；业务样本值已排除。原生YAML不包含审核历史。"}); }
    return <section className={`mapping-workspace ${inspectorOpen?"":"inspector-collapsed"}`} aria-label={mode === "objects" ? "业务对象与标识键审核工作区" : "跨表关系审核工作区"}>
  <div className="mapping-main">
  <div className="document-heading"><h1>{mode === "objects" ? "业务对象与标识键" : "关系审核"}</h1><span>依据已审核术语 · 业务行未校验</span></div>
  <div className="mapping-toolbar" role="toolbar" aria-label="映射操作">
   <button disabled={busy || running || !project.reviewedTermIds.length} onClick={() => void run({ kind: "mapping.start", id: project.id, revision: project.revision })}><Icon name="refresh"/>扫描已审核术语</button>
   <button disabled={busy || !running} onClick={() => void run({ kind: "mapping.cancel", id: project.id })}><Icon name="debug-stop"/>取消扫描</button>
   <button disabled={busy} onClick={() => void backup()}><Icon name="save"/>项目备份</button>
   <label className="mapping-filter"><span>状态</span><select aria-label="候选状态筛选" value={filter} onChange={e => { setFilter(e.target.value); setPage(0); setSelected(""); }}><option value="all">全部</option>{Object.entries(states).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
  </div>
  <p className="mapping-boundary"><Icon name="shield"/>{phraseWrap("候选仅依据结构声明与已审核术语，接受前请核对业务含义。")}</p><details className="mapping-technical"><summary>审核边界与技术说明</summary><p>{phraseWrap("声明外键（FK）不代表业务行完整性通过。同实体候选未进行值包含或真实联查验证，不会自动合并；业务对象对应上游 Concept，标识键对应概念键。")}</p></details>
  <div role="status" aria-live="polite" className="mapping-job">{running && <Icon name="loading" spin/>}{project.mapping.job.status === "idle" ? "尚未扫描。先在术语建模中逐项审核，再构建候选。" : project.mapping.job.message}</div>
  {message && <p role={message.kind==="error"?"alert":"status"} className={`mapping-message ${message.kind}`}>{message.text}</p>}
  {project.mapping.warnings.length > 0 && <details className="object-group"><summary><Icon name="warning"/>来源或隔离提示（{project.mapping.warnings.length}）</summary><ul>{project.mapping.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></details>}
  <div className="mapping-list"><div className="table-scroll"><table className="data-grid"><thead><tr><th>候选对象</th><th>类型</th><th>审核</th></tr></thead><tbody>{shown.map(p => <tr key={p.id} aria-selected={selected === p.id} className={selected === p.id ? "selected" : ""} onClick={() => setSelected(p.id)}><td><button className="mapping-link" onClick={() => setSelected(p.id)} title={p.name}>{p.name}</button></td><td>{kinds[p.kind]}</td><td>{states[p.status]}</td></tr>)}</tbody></table>{shown.length === 0 && <p className="grid-footnote">{all.length>0?<>当前筛选没有候选。<button onClick={()=>{setFilter("all");setPage(0);}}>显示全部候选</button></>:project.mapping.job.status==="idle"?"尚未扫描。请先审核术语，再扫描候选。":mode==="relations"?"尚无声明外键候选。请核对源结构声明，并先接受业务对象和标识键；同名 id 不会自动形成关系。":"当前没有业务对象候选。请核对术语审核状态与来源映射。"}</p>}</div>
   <div className="mapping-pages"><button disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>上一页</button><span>{safePage + 1} / {pages} · {filtered.length}条</span><button disabled={safePage + 1 >= pages} onClick={() => setPage(safePage + 1)}>下一页</button></div></div>
  {mode === "objects" && <details className="object-group" open><summary><Icon name="symbol-namespace"/>已保存业务对象（{project.model.semantic_layer.concepts.length}）</summary><div className="table-scroll"><table className="data-grid"><thead><tr><th>名称</th><th>成员术语</th><th>完整标识键</th><th>操作</th></tr></thead><tbody>{project.model.semantic_layer.concepts.slice(safeObjectPage*40,(safeObjectPage+1)*40).map(c => <tr key={c.id}><td>{c.name}</td><td>{c.term_ids.map(id => project.model.semantic_layer.terms.find(t => t.id === id)?.name ?? id).join(" / ")}</td><td>{c.keys.map(k => `${k.name} (${k.column_ids.length}列)`).join("；") || "无声明键"}</td><td><button disabled={busy || running} onClick={() => { if (window.confirm("删除该业务对象？术语不删除；若键被关系引用则阻止删除。"))
        void run({ kind: "mapping.remove", id: project.id, revision: project.revision, conceptId: c.id }); }}>删除对象</button></td></tr>)}</tbody></table></div>{objectPages>1&&<div className="mapping-pages"><button disabled={safeObjectPage===0} onClick={()=>setObjectPage(safeObjectPage-1)}>上一页对象</button><span>{safeObjectPage+1} / {objectPages}</span><button disabled={safeObjectPage+1>=objectPages} onClick={()=>setObjectPage(safeObjectPage+1)}>下一页对象</button></div>}</details>}
  <details className="object-group"><summary><Icon name="history"/>本地变化记录（最近{project.mapping.history.length}条）</summary><p>当前显示最近30条，备份最多含最近2000条；不是不可篡改企业审计。较早记录已轮转{project.mapping.historyTruncated}条。</p><ol className="mapping-history">{project.mapping.history.slice(-30).reverse().map((h, i) => <li key={i}><time>{new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", dateStyle: "short", timeStyle: "medium" }).format(new Date(h.at))} UTC+8</time> · {h.action} · {h.detail}</li>)}</ol></details>
  <details className="object-group" onToggle={e=>setShowNative(e.currentTarget.open)}><summary>原生技术数据（Concept / semantic FK / SQL，仅查看）</summary>{showNative&&<pre>{JSON.stringify({ concepts: project.model.semantic_layer.concepts, semantic_fks: project.model.semantic_layer.semantic_fks, joins: project.model.data_layer.joins, sql_attributes: project.model.semantic_layer.sql_attributes, custom_analyses: project.model.semantic_layer.custom_analyses }, null, 2)}</pre>}</details>
  </div>
  {inspectorOpen && <aside className="mapping-evidence" aria-label="候选来源与审核"><div className="pane-title">来源与证据{onToggleInspector && <button aria-label="收起详情面板" title="收起详情面板" onClick={onToggleInspector}><Icon name="close"/></button>}</div><div className="inspector-scroll">{item ? <>
    <h3>{phraseWrap(item.name)}</h3><p>{kinds[item.kind]} · {states[item.status]}</p><ul>{item.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul>
    {item.pairs.length > 0 && <details><summary>完整列映射（{item.pairs.length}列）</summary><pre className="mapping-column-labels">{item.pairs.map(p => `${columnLabel(labels, p.source)}\n→ ${columnLabel(labels, p.target)}`).join("\n\n")}</pre><details className="mapping-id-diagnostics"><summary>内部 ID 诊断</summary><pre>{item.pairs.map(p => `${p.source}\n→ ${p.target}`).join("\n\n")}</pre></details></details>}
    {item.status === "pending" && <><label className="mapping-confirm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)}/>我已核对来源，确认接受{item.kind === "merge" ? "为同一业务实体的人工判断" : "此候选"}；软件未验证业务行完整性。</label><div className="mapping-actions"><button disabled={busy || running || !confirmed} onClick={() => void decide(item, "accept")}><Icon name="check"/>接受</button><button disabled={busy || running} onClick={() => void decide(item, "reject")}><Icon name="close"/>拒绝</button></div></>}
    {item.kind === "relation" && item.status === "accepted" && <div className="mapping-actions"><button disabled={busy || running} onClick={() => void run({ kind: "mapping.preview", id: project.id, proposalId: item.id }).then(r => { if (r?.kind === "mapping.preview")
            setSql(r.sql + "\n\n-- " + r.warnings.join("\n-- ")); })}><Icon name="eye"/>查询计划预览</button><button disabled={busy || running} onClick={() => void run({ kind: "mapping.retract", id: project.id, revision: project.revision, proposalId: item.id })}>撤回本次关系</button></div>}
   </> : <p className="cjk-prose">{phraseWrap("从列表中选择候选，查看其来源。请先接受业务对象及标识键，再处理关系或同实体候选。")}</p>}
   {sql && <div className="mapping-query"><strong>仅预览 · 未执行</strong><pre>{sql}</pre></div>}
  </div></aside>}
 </section>;
}
