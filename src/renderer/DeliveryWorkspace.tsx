import React from "react";
import type { Project } from "../core/model.js";
import { Icon } from "./Icon.js";
import { projectWorkflow } from "./project-workflow.js";

export function DeliveryWorkspace({ project, busy, onExport, onBackup, onImport }: {
  project: Project;
  busy: boolean;
  onExport: () => void;
  onBackup: () => void;
  onImport: () => void;
}) {
  const flow = projectWorkflow(project);
  return <section className="delivery-workspace" aria-label="导出交付工作区">
    <div className="document-heading"><h1>导出交付</h1><span>修订 {project.revision} · 数据保留在本机</span></div>
    <h2>交付前检查</h2>
    <table className="data-grid delivery-checks"><thead><tr><th>检查项</th><th>当前记录</th><th>说明</th></tr></thead><tbody>
      <tr><td>本体术语</td><td>已审核 {flow.reviewed} / {flow.total}<progress className="delivery-review-progress" aria-label="术语审核完成度" value={flow.reviewed} max={Math.max(1,flow.total)}/></td><td>{flow.total === 0 ? "尚无术语" : flow.reviewed === flow.total ? "术语审核已完成" : "存在待审核定义"}</td></tr>
      <tr><td>业务对象</td><td>已保存 {project.model.semantic_layer.concepts.length} · 待处理 {flow.pendingObjects}</td><td>人工接受不等于业务值验证</td></tr>
      <tr><td>跨表关系</td><td><span className="delivery-metric">已保存 {project.model.semantic_layer.semantic_fks.length} 列映射</span> · <span className="delivery-metric">待处理 {flow.pendingRelations} 组</span></td><td>复合关系可含多列映射；声明不保证数据完整性</td></tr>
      <tr><td>候选扫描</td><td>{project.mapping.job.status === "completed" ? "已扫描" : project.mapping.job.status === "running" ? "扫描中" : "请核对扫描状态"}</td><td>{project.mapping.job.status === "idle" ? "尚未扫描，不代表没有关系" : project.mapping.job.message}</td></tr>
    </tbody></table>
    <h2>选择交付内容</h2>
    <table className="data-grid delivery-formats"><thead><tr><th>文件</th><th>用途与保留范围</th><th>操作</th></tr></thead><tbody>
      <tr><td>本体模型 · YAML</td><td>面向上游格式交换。保留结构、术语、业务对象与关系；不含工作台审核历史，再导入后术语重新待审。</td><td><button disabled={busy} onClick={onExport}><Icon name="export"/>导出本体 YAML</button></td></tr>
      <tr><td>完整项目 · .owproject</td><td>用于继续工作或恢复。保留已保存模型、审核决定与最近变化记录；导入为独立项目，不覆盖原项目。</td><td><button disabled={busy || project.mapping.job.status === "running"} onClick={onBackup}><Icon name="save"/>完整项目备份</button></td></tr>
    </tbody></table>
    <div className="delivery-actions"><button disabled={busy} onClick={onImport}><Icon name="folder-opened"/>导入 / 恢复备份</button><span className="cjk-prose">两种导出均排除样本值；文件仍含业务定义，请妥善保管。</span></div>
    <details className="object-group"><summary>恢复方式与版本兼容</summary><ol><li>选择“导入 / 恢复备份”，打开可信的 .owproject 文件。</li><li>确认本机解析并设置新项目名称；导入不会覆盖已有项目。</li><li>核对术语审核数量、对象、关系及变化记录，再继续编辑。</li></ol><p>旧项目缺少新增映射字段时自动兼容；建议升级前保存完整备份。旧版程序不保证能读取新版备份。当前记录不是不可篡改审计。</p></details>
    <p className="delivery-release-note"><Icon name="info"/>开发候选：尚未完成 Windows 原生安装、升级及卸载验收，不是企业正式版。</p>
  </section>;
}
