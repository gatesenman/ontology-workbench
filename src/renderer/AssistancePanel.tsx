import { hasDefinitionChange } from '../core/assistance/changes.js';
import React, { useEffect, useRef, useState } from 'react';
import { execute } from './bridge.js';
import { Icon } from './Icon.js';
import type { Project } from '../core/model.js';
import type { AssistPlan, AssistProposal, AssistReply } from '../core/assistance/contracts.js';
type Props = {
    project: Project;
    target: {
        kind: 'definition';
        termId: string;
        attributeId: string;
    } | {
        kind: 'rules';
    };
    onClose: () => void;
    onProject: (p: Project) => void;
    onLocate: (termId: string, attributeId: string) => void;
};
type State = {
    kind: 'loading';
} | {
    kind: 'plan';
    plan: AssistPlan;
} | {
    kind: 'running';
    plan: AssistPlan;
} | {
    kind: 'proposal';
    proposal: AssistProposal;
} | {
    kind: 'applied';
    proposal: AssistProposal;
    revision: number;
} | {
    kind: 'rules';
    result: Extract<AssistReply, {
        kind: 'assist.rules';
    }>;
} | {
    kind: 'error' | 'notice';
    message: string;
};
export function AssistancePanel({ project, target, onClose, onProject, onLocate }: Props) {
    const [state, setState] = useState<State>({ kind: 'loading' }), [consent, setConsent] = useState(false), [committing, setCommitting] = useState(false);
    const epoch = useRef(0), session = useRef<string | undefined>(undefined), closeButton = useRef<HTMLButtonElement>(null);
    useEffect(() => { let live = true; closeButton.current?.focus(); void (async () => { const result = await execute(target.kind === 'rules' ? { kind: 'assist.rules', projectId: project.id, revision: project.revision } : { kind: 'assist.plan', projectId: project.id, revision: project.revision, termId: target.termId, attributeId: target.attributeId }); if (!live) {
        if (result.ok && result.value.kind === 'assist.plan')
            void execute({ kind: 'assist.cancel', id: result.value.plan.id });
        return;
    } if (!result.ok) {
        setState({ kind: 'error', message: result.message + ' [' + result.code + ']' });
        return;
    } if (result.value.kind === 'assist.plan') {
        session.current = result.value.plan.id;
        setState({ kind: 'plan', plan: result.value.plan });
    }
    else if (result.value.kind === 'assist.rules')
        setState({ kind: 'rules', result: result.value }); })(); return () => { live = false; epoch.current++; if (session.current)
        void execute({ kind: 'assist.cancel', id: session.current }); }; }, []);
    async function cancel() { epoch.current++; if (session.current)
        await execute({ kind: 'assist.cancel', id: session.current }); setState({ kind: 'notice', message: '已取消；未采用的建议不会改动项目。可关闭后重新预览。' }); }
    async function run() { if (state.kind !== 'plan' || !consent)
        return; const plan = state.plan, token = ++epoch.current; setState({ kind: 'running', plan }); const r = await execute({ kind: 'assist.run', id: plan.id, consent: true }); if (token !== epoch.current)
        return; if (!r.ok)
        setState({ kind: 'error', message: r.message + ' [' + r.code + ']' });
    else if (r.value.kind === 'assist.proposal')
        setState({ kind: 'proposal', proposal: r.value.proposal }); }
    async function adopt() { if (state.kind !== 'proposal' || !hasDefinitionChange(state.proposal.before, state.proposal.after))
        return; const proposal = state.proposal; setCommitting(true); try {
        const r = await execute({ kind: 'assist.apply', id: proposal.id, revision: proposal.revision });
        if (!r.ok)
            setState({ kind: 'error', message: r.message + ' [' + r.code + ']' });
        else if (r.value.kind === 'project') {
            onProject(r.value.project);
            setState({ kind: 'applied', proposal, revision: r.value.project.revision });
        }
    }
    finally {
        setCommitting(false);
    } }
    async function undo() { if (state.kind !== 'applied')
        return; setCommitting(true); try {
        const r = await execute({ kind: 'assist.undo', id: state.proposal.id, revision: state.revision });
        if (!r.ok)
            setState({ kind: 'error', message: r.message + ' [' + r.code + ']' });
        else if (r.value.kind === 'project') {
            onProject(r.value.project);
            setState({ kind: 'notice', message: '已撤销本次采纳并恢复原定义与原审核状态。需要新建议时请重新预览。' });
        }
    }
    finally {
        setCommitting(false);
    } }
    const proposal = state.kind === 'proposal' || state.kind === 'applied' ? state.proposal : null;
    return <div className="modal-backdrop assist-backdrop"><section className="modal assistant-panel" role="dialog" aria-modal="true" aria-label={target.kind === 'rules' ? '命名与缺定义规则检查' : '真实模型字段释义辅助'} onKeyDown={e => { if (e.key === 'Escape' && !committing) {
        e.stopPropagation();
        onClose();
    } if (e.key === 'Tab') {
        const elements = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),summary,a[href]'));
        const first = elements[0], last = elements.at(-1);
        if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last?.focus();
        }
        else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first?.focus();
        }
    } }}>
 <header className="assistant-heading"><div><span className="section-label">{target.kind === 'rules' ? '确定性规则 · 不调用模型' : '字段级辅助 · 真实模型，非合成响应'}</span><h2>{target.kind === 'rules' ? '命名与缺定义检查' : '完善字段释义'}</h2></div><button ref={closeButton} disabled={committing} onClick={onClose} aria-label="关闭辅助窗口"><Icon name="close"/></button></header>
 <div className="assistant-body">
 {state.kind === 'loading' && <p role="status">正在读取当前项目修订与输入范围，不联网推理。</p>}
 {(state.kind === 'error' || state.kind === 'notice') && <p role={state.kind === 'error' ? 'alert' : 'status'} className={`inline-notice ${state.kind === 'error' ? 'error' : ''}`}>{state.message}</p>}
 {(state.kind === 'plan' || state.kind === 'running') && <><p><strong>{state.plan.path}</strong></p><p className="property-hint">{state.plan.notice}</p><div className="assistant-route"><Icon name="shield"/>{state.plan.mode === 'local' ? '默认本地模型 · 数据留在本机' : '在线模型 · 明确同意后发送'}<code>{state.plan.model || '未配置'}</code><span>接收方：{state.plan.destination || '尚未配置'}</span></div><details open><summary>{state.kind === 'running' ? '本次请求内容（已确认，正在调用）' : '完整请求预览（当前未发送）'}</summary><pre>{state.plan.body}</pre></details>{state.kind === 'plan' ? <><label className="check-row"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)}/>我已核对以上范围，同意{state.plan.mode === 'local' ? '在本机推理' : '向所选在线模型发送'}。</label><button className="primary" disabled={!consent || state.plan.readiness !== 'sendable'} title={state.plan.readiness === 'unconfigured' ? '先在模型设置完成配置；本地模型可在诊断中检查' : '仅为所选字段生成释义建议，不直接保存'} onClick={() => void run()}><Icon name="sparkle"/>生成释义建议</button></> : <><p role="status"><Icon name="loading" spin/>正在启动或调用真实模型；尚未写入项目。</p><button onClick={() => void cancel()}><Icon name="debug-stop"/>取消推理</button></>}</>}
 {proposal && <><p><strong>{proposal.path}</strong> · {proposal.mode === 'local' ? '本地' : '在线'} / {proposal.model}</p><div className="assistant-diff"><div><h3>修改前</h3><p>{proposal.before || '（空定义）'}</p></div><div><h3>模型建议</h3><p>{proposal.after}</p></div></div><p className="property-hint">{proposal.notice}</p>{state.kind === 'proposal' ? <div className="assistant-actions"><button disabled={committing} onClick={onClose}>不采用</button><button className="primary" disabled={committing || !hasDefinitionChange(proposal.before, proposal.after)} title={hasDefinitionChange(proposal.before, proposal.after) ? '只修改当前字段释义，并重置所属术语审核' : '没有可保存的差异；原审核状态和修订保留'} onClick={() => void adopt()}>{hasDefinitionChange(proposal.before, proposal.after) ? '采用并保存 · 重置本术语审核' : '无变化，无需采用'}</button></div> : <><p role="status">已保存为修订 {state.kind === 'applied' ? state.revision : ''}。定义仍需人工审核。只有没有后续修改时才能安全撤销。</p><button disabled={committing} onClick={() => void undo()}>撤销此次采纳</button></>}</>}
 {state.kind === 'rules' && <><p className="property-hint">检查已保存修订 {project.revision}。仅检查同一术语内不同字段重名及空释义；不推断语义正确性，不自动修改。</p>{state.result.issues.length === 0 ? <p>当前规则未发现问题。这不是业务口径或AI质量认证。</p> : <ul className="rule-findings">{state.result.issues.map((issue, i) => <li key={issue.termId + issue.attributeId + issue.rule + i}><span className="badge">{issue.rule === 'duplicate-name' ? '命名重复' : '缺少释义'}</span><strong>{issue.path}</strong><p>{issue.message}</p><button onClick={() => onLocate(issue.termId, issue.attributeId)}>定位字段</button></li>)}</ul>}{state.result.truncated && <p>已达到500条显示上限，请分项目处理。</p>}</>}
 </div><footer className="assistant-footer">{committing ? '正在原子提交，请勿关闭。' : '取消/关闭不采纳不会修改项目。建议只在当前会话有效；项目保存后可正常重开。'}</footer>
 </section></div>;
}
