import React, { useEffect, useState } from "react";
import type { LocalState } from "../core/ai/local-contracts.js";
import type { ApplicationHealthReport } from "../core/health-contracts.js";
import { Icon } from "./Icon.js";
import { execute, mode } from "./bridge.js";
const stateName = {
  ready: "基础功能就绪",
  degraded: "部分能力需注意",
  blocked: "自检失败 · 已保护写入",
};
export function HealthPanel({
  onChange,
}: {
  onChange?: (report: ApplicationHealthReport) => void;
}) {
  const [local,setLocal]=useState<LocalState | undefined>();
  const [report, setReport] = useState<ApplicationHealthReport | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function load(refresh = false) {
    setBusy(true);
    const r = await execute({
      kind: refresh ? "app.health.refresh" : "app.health",
    });
    const config=await execute({kind:"ai.config.get"});
    if(config.ok && config.value.kind==="ai.config")setLocal(config.value.status.local);
    setBusy(false);
    if (r.ok && r.value.kind === "app.health") {
      setReport(r.value.report);
      onChange?.(r.value.report);
      setError("");
    } else if (!r.ok) setError(r.message);
  }
  useEffect(() => {
    void load();
  }, []);
  function download() {
    if (!report) return;
    const text = JSON.stringify({...report,localInference:local?{state:local.state,model:local.model,engine:local.engine,errorCode:local.errorCode}:undefined}, null, 2);
    const url = URL.createObjectURL(
      new Blob([text], { type: "application/json;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "ontology-local-diagnostics.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  return (
    <section className="system-panel">
      <div className="page-heading">
        <div>
          <h1>
            <Icon name="settings-gear" /> 系统与诊断
          </h1>
          <p>
            安装后自动初始化和自检。不需要终端，不下载模型，不自动上传诊断。
          </p>
        </div>
        <button disabled={busy} onClick={() => void load(true)}>
          <Icon name={busy ? "loading" : "refresh"} spin={busy} />{" "}
          {busy ? "检测中…" : "重新检测"}
        </button>
      </div>
      {error && (
        <div className="notification error" role="alert">
          {error}
        </div>
      )}
      {report && (
        <>
          <section className="panel">
            <div className="section-title">
              <h2>
                <Icon
                  name={
                    report.status === "ready"
                      ? "shield"
                      : report.status === "blocked"
                        ? "error"
                        : "warning"
                  }
                />{" "}
                {stateName[report.status]}
              </h2>
              <span className="pill subtle">开发版 {report.version}</span>
            </div>
            <p>
              {report.firstRun ? "首次启动初始化已执行。" : ""}
              {report.upgradeFrom
                ? `检测到版本变化：${report.upgradeFrom} → ${report.version}。`
                : ""}
              修复安装文件或权限后，请重新检测并重启软件。未知格式不会自动降级覆盖。
            </p>
            <p className="muted">
              本机 {report.platform} / {report.arch} ·{" "}
              {mode === "desktop"
                ? `Electron ${report.electron}，内置 Node ${report.bundledNode}`
                : "浏览器验收服务，不代表 Windows 桌面启动验证"}{" "}
              · 项目格式 {report.storageFormat}
            </p>
            <div className="health-checks">
              {report.checks.map((c) => (
                <article className={`health-check ${c.state}`} key={c.id}>
                  <strong>
                    <Icon
                      name={
                        c.state === "pass"
                          ? "pass"
                          : c.state === "warning"
                            ? "warning"
                            : "error"
                      }
                    />{" "}
                    {c.label}
                  </strong>
                  <p>{c.message}</p>
                </article>
              ))}
            </div>
            <button onClick={download}>
              <Icon name="save" /> 保存脱敏诊断报告到本机
            </button>
            <p className="muted">
              只含上述检查、版本、平台与模型状态/错误码，不含项目内容、路径、模型地址、密钥、账户或原始异常。保存不等于发送，分享前仍请自行检查。
            </p>
          </section>
          {local && <section className="panel"><h2><Icon name={local.state==="error"?"warning":"shield"}/> 内置本地推理</h2><p><strong>{local.model}</strong> · {local.engine}</p><p role="status">{local.detail}{local.errorCode?`（${local.errorCode}）`:""}</p><p className="muted">基础自检与模型状态独立；缺模型也能导入、编辑、导出。请在“AI生成”重新校验文件、停止引擎或明确选择在线服务。诊断不会启动推理。</p></section>}
          <section className="panel">
            <h2>
              <Icon name="package" /> 安装包内含什么
            </h2>
            <p>
              Electron / Chromium / Node 运行时、隔离 worker、SQLite WASM、YAML
              与模型校验库、中文界面、本地项目存储，以及完整离线包的 Qwen
              量化权重与 CPU 推理引擎。基础流程不需要另装
              Python、Node、Docker、数据库或模型密钥。
            </p>
            <p>
              SQLite 是内置结构解析引擎；项目以本机 JSON
              原子保存和备份，不依赖外部数据库服务。当前未集成上游 Postgres
              流水线，不能称已完整内置上游所有服务。
            </p>
          </section>
          <section className="panel">
            <h2>
              <Icon name="info" /> 模型与升级边界
            </h2>
            <p>
              默认内置 Qwen2.5-1.5B-Instruct（Q4_K_M）CPU
              模型，首次生成时自动加载，数据留在本机，无需密钥。可在 AI
              工作区查看状态、校验或停止。小模型只生成需人工审核的术语草稿，不等于完整上游能力；建议
              8GB
              以上内存。缺失或损坏时不自动下载、不转云端。您也可主动选择兼容在线服务，先配置、查看发送内容，再明确同意发送。
            </p>
            <p>
              当前没有自动更新或签名发行。新版本需由可信交付渠道取得完整安装包，安装器保留用户项目；覆盖升级和卸载保留行为仍待
              Windows 原生实测。不要为安装或运行关闭安全软件或系统策略。
            </p>
          </section>
        </>
      )}
    </section>
  );
}
