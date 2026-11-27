import { Icon } from "./Icon.js";
import React, { useEffect, useState } from "react";
import { tablesOf } from "../core/model.js";
import type { Project } from "../core/model.js";
import type {
  ConfigStatus,
  GenerationPlan,
  GenerationJob,
  ModelConfig,
} from "../core/ai/contracts.js";
import type { Command } from "../core/protocol.js";
import { execute, mode } from "./bridge.js";
import { localEngineGuidance, startingGuidance } from "../core/ai/local-guidance.js";

const labels: Record<GenerationJob["status"], string> = {
  queued: "已排队",
  running: "处理中",
  cancelling: "正在取消",
  cancelled: "已取消",
  failed: "失败",
  interrupted: "启动前中断",
  succeeded: "草稿已保存",
};
const active = (job: GenerationJob) =>
  ["queued", "running", "cancelling"].includes(job.status);
const initial: ModelConfig = {
  baseUrl: "",
  model: "",
  timeoutSeconds: 60,
  allowLoopbackHttp: false,
  storage: "session",
};
export function AIWorkspace({
  project,
  onOpenResult,
}: {
  project: Project;
  onOpenResult(id: string): void;
}) {
  const tables = tablesOf(project.model);
  const [status, setStatus] = useState<ConfigStatus | null>(null);
  const [config, setConfig] = useState<ModelConfig>(initial);
  const [key, setKey] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [instructions, setInstructions] = useState("");
  const [plan, setPlan] = useState<GenerationPlan | null>(null);
  const [consent, setConsent] = useState(false);
  const [jobs, setJobs] = useState<GenerationJob[]>([]);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [startClock, setStartClock] = useState(0);
  const inFlight = jobs.some(active);
  async function call(command: Command) {
    const result = await execute(command);
    if (!result.ok) {
      setError(`${result.message} [${result.code}]`);
      return null;
    }
    return result.value;
  }
  useEffect(() => {
    let live = true;
    void execute({ kind: "ai.config.get" }).then((r) => {
      if (!live) return;
      if (r.ok && r.value.kind === "ai.config") {
        setStatus(r.value.status);
        setConfig(r.value.status.config);
      } else if (!r.ok) setError(r.message);
    });
    const poll = async () => {
      const r = await execute({ kind: "ai.jobs" });
      if (!live) return;
      const configuration = await execute({ kind: "ai.config.get" });
      if (!live) return;
      if (configuration.ok && configuration.value.kind === "ai.config")
        setStatus(configuration.value.status);
      if (r.ok && r.value.kind === "ai.jobs") setJobs(r.value.jobs);
      else if (!r.ok) setError(r.message);
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 1000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    setSelected([]);
    setPlan(null);
    setConsent(false);
    setInstructions("");
  }, [project.id, project.revision]);
  useEffect(() => {
    if (status?.local?.state !== "starting") {
      setStartClock(0);
      return;
    }
    const origin = Date.now();
    const timer = window.setInterval(() => setStartClock(Date.now() - origin), 1000);
    return () => window.clearInterval(timer);
  }, [status?.local?.state]);
  const invalidate = () => {
    setPlan(null);
    setConsent(false);
    setNote("");
  };
  function changeConfig(patch: Partial<ModelConfig>) {
    setConfig({ ...config, ...patch });
    invalidate();
  }
  async function saveConfig(clearKey = false) {
    setBusy(true);
    setError("");
    invalidate();
    const value = await call({
      kind: "ai.config.set",
      config,
      ...(key ? { apiKey: key } : {}),
      clearKey,
    });
    setKey("");
    setBusy(false);
    if (value?.kind === "ai.config") {
      setStatus(value.status);
      setConfig(value.status.config);
      setNote(
        clearKey
          ? "密钥已清除；未发起模型请求。"
          : "设置已保存；未测试服务、未发送任何结构。保存配置不等于服务已验证。更换服务地址会清除旧密钥，请重新填写。",
      );
    }
  }
  async function preview() {
    setBusy(true);
    setError("");
    invalidate();
    const value = await call({
      kind: "ai.plan",
      projectId: project.id,
      revision: project.revision,
      tableIds: selected,
      instructions: status?.mode === "local" ? "" : instructions,
    });
    if (value?.kind === "ai.plan") setPlan(value.plan);
    setBusy(false);
  }
  async function start() {
    if (!plan || !consent) return;
    setBusy(true);
    setError("");
    const value = await call({
      kind: "ai.start",
      planId: plan.id,
      consent: true,
    });
    invalidate();
    if (value?.kind === "ai.job")
      setJobs((previous) => [
        value.job,
        ...previous.filter((j) => j.id !== value.job.id),
      ]);
    setBusy(false);
  }
  async function selectMode(next: "local" | "online") {
    setBusy(true);
    invalidate();
    setError("");
    setKey("");
    const r = await call({ kind: "ai.mode.set", mode: next });
    if (r?.kind === "ai.config") {
      setStatus(r.status);
      setConfig(r.status.config);
    }
    setBusy(false);
  }
  async function localControl(action: "check" | "stop") {
    setBusy(true);
    invalidate();
    setError("");
    const r = await call({ kind: "ai.local.control", action });
    if (r?.kind === "ai.config") {
      setStatus(r.status);
      setConfig(r.status.config);
    }
    setBusy(false);
  }
  const configEdited =
    JSON.stringify(config) !== JSON.stringify(status?.config) || !!key;
  return (
    <div className="ai-workspace">
      <div className="page-heading">
        <div>
          <h1>
            <Icon name="sparkle" /> AI 术语草稿
          </h1>
          <p>所选结构 → 模型建议 → 独立待审核项目。原项目始终不改动。</p>
        </div>
        <span className="pill amber">开发候选</span>
      </div>
      <details className="ai-scope-details"><summary>推理方式与功能范围</summary>
        <p>
          适配真实 OpenAI 兼容 Chat Completions JSON 协议，复用 NVIDIA
          术语抽取提示约束；并非完整 Python
          编译、推断关系或嵌入检索。默认使用完整离线包内的本地模型；只有主动选择并配置在线模型、明确同意后才会外发，不会用演示结果替代推理。
        </p>
      </details>
      {mode === "preview" && (
        <p className="warning-text">
          浏览器验收模式：仅会话密钥，不支持系统加密。请只用合成数据和本地协议测试服务，不在此验收中填写实际密钥。
        </p>
      )}
      {error && (
        <div role="alert" className="notification error">
          {error}
        </div>
      )}
      {note && (
        <p role="status" className="notification">
          {note}
        </p>
      )}
      <section className="panel provider-choice">
        <h2>
          <Icon name="shield" /> 1 · 选择模型运行位置
        </h2>
        <div className="provider-switch" role="group" aria-label="模型运行位置">
          <button
            className={status?.mode === "local" ? "primary" : ""}
            disabled={busy || inFlight}
            onClick={() => void selectMode("local")}
          >
            <Icon name="database" /> 内置本地模型（默认）
          </button>
          <button
            className={status?.mode === "online" ? "primary" : ""}
            disabled={busy || inFlight}
            onClick={() => void selectMode("online")}
          >
            <Icon name="references" /> 在线模型（用户选择）
          </button>
        </div>
        {status?.mode === "local" && (
          <div className="local-model-status">
            <strong>{status.local?.model ?? "内置轻量中文模型"}</strong>
            <p role="status">
              <Icon
                name={
                  status.local?.state === "starting"
                    ? "loading"
                    : status.local?.state === "error"
                      ? "warning"
                      : "shield"
                }
                spin={status.local?.state === "starting"}
              />
              {status.local?.state === "starting" && startClock
                ? startingGuidance(startClock)
                : status.local?.detail}
            </p>
            {localEngineGuidance(status.local?.errorCode) && (
              <p role="alert" className="warning-text">
                {localEngineGuidance(status.local?.errorCode)}
              </p>
            )}
            <p className="muted">
              {status.local?.engine} · CPU · 无需密钥、模型 ID
              或本机服务地址。结构仅交给本机进程，不发送至外部。轻量模型只给待审核建议，不能替代专业审查。
            </p>
            <div className="actions">
              <button
                disabled={busy || inFlight}
                onClick={() => void localControl("check")}
              >
                <Icon name="refresh" /> 重新检查模型
              </button>
              <button
                disabled={busy || inFlight || status.local?.state !== "running"}
                onClick={() => void localControl("stop")}
              >
                <Icon name="debug-stop" /> 停止引擎释放内存
              </button>
            </div>
          </div>
        )}
      </section>
      {status?.mode !== "local" && (
        <section className="panel">
          <div className="section-title">
            <h2>
              <Icon name="key" /> 1 · 配置模型服务
            </h2>
            <span className={`pill ${status?.ready ? "subtle" : "amber"}`}>
              {status?.ready ? "已配置（未测试服务）" : "未启用 · 仍可离线预览"}
            </span>
          </div>
          <p className="muted">
            需要支持 response_format=json_object 的服务。除明确允许的本机回环
            HTTP 外，必须使用有效 HTTPS；拒绝 URL
            凭据和跳转。模型可能计费，本应用不充值、不自动重试。
          </p>
          <fieldset disabled={busy || inFlight} className="ai-fields">
            <label>
              服务基础地址（例如以 /v1 结尾；不要填写密钥）
              <input
                value={config.baseUrl}
                placeholder="例如 https://integrate.api.nvidia.com/v1（示例，未启用）"
                maxLength={2048}
                onChange={(e) => changeConfig({ baseUrl: e.target.value })}
              />
            </label>
            <label>
              模型名称
              <input
                value={config.model}
                maxLength={200}
                placeholder="由服务商提供的真实模型 ID"
                onChange={(e) => changeConfig({ model: e.target.value })}
              />
            </label>
            <label>
              API 密钥
              <input
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={key}
                maxLength={4096}
                placeholder={
                  status?.hasKey
                    ? "留空保持当前密钥；更换地址须重新填写"
                    : "仅由您填写，不从环境或其他账户读取"
                }
                onChange={(e) => {
                  setKey(e.target.value);
                  invalidate();
                }}
              />
            </label>
            <label>
              密钥保存方式
              <select
                value={config.storage}
                onChange={(e) =>
                  changeConfig({
                    storage: e.target.value === "system" ? "system" : "session",
                  })
                }
              >
                <option value="session">仅本次会话，关闭即需重填</option>
                <option
                  value="system"
                  disabled={!status?.systemStorageAvailable}
                >
                  系统加密（Windows DPAPI；不可用时拒绝保存）
                </option>
              </select>
            </label>
            <label>
              每张表的超时（5–120 秒；任务总上限 180 秒）
              <input
                type="number"
                min={5}
                max={120}
                value={config.timeoutSeconds}
                onChange={(e) =>
                  changeConfig({ timeoutSeconds: Number(e.target.value) })
                }
              />
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={config.allowLoopbackHttp}
                onChange={(e) =>
                  changeConfig({ allowLoopbackHttp: e.target.checked })
                }
              />
              允许本机回环 HTTP（仅本地服务/协议测试，不允许局域网明文）
            </label>
            <div className="actions">
              <button className="primary" onClick={() => void saveConfig()}>
                <Icon name="save" /> 保存配置（不联网）
              </button>
              <button
                onClick={() => void saveConfig(true)}
                disabled={!status?.hasKey && status?.keyState !== "locked"}
              >
                <Icon name="key" /> 清除密钥
              </button>
            </div>
          </fieldset>
          {status?.keyState === "locked" && (
            <p className="warning-text">
              先前加密配置不可解锁或已损坏，未回退为明文。请重填密钥或选择会话模式。
            </p>
          )}
        </section>
      )}
      <section className="panel">
        <div className="section-title">
          <h2>
            <Icon name="table" /> 2 · 选择结构范围
          </h2>
          <span>
            {selected.length} / {tables.length} 张表
          </span>
        </div>
        <p>
          只发送所选表和字段的
          ID、名称、类型、可空性、声明主键，以及所选范围内的外键
          ID；另含下方您主动填写的背景和系统提示。
          <strong>
            不发送业务行、样例值、文件路径、表字段注释、原有术语、SQL、概念、数据库地址或密码。
          </strong>
          名称本身也可能敏感，请在预览中确认。
        </p>
        <p className="muted">
          首版每次最多 10 张表 / 200 个字段 / 128 KiB
          请求。新草稿复制完整结构（清除样例值），仅为所选表建立新术语，不复制原术语、SQL
          和概念；原项目保留。
        </p>
        <fieldset disabled={busy || inFlight}>
          <div className="ai-table-list">
            {tables.map((t) => (
              <label className="checkbox" key={t.id}>
                <input
                  type="checkbox"
                  disabled={!t.columns.length}
                  checked={selected.includes(t.id)}
                  onChange={(e) => {
                    setSelected(
                      e.target.checked
                        ? [...selected, t.id]
                        : selected.filter((id) => id !== t.id),
                    );
                    invalidate();
                  }}
                />
                {t.name || t.id}
                <span className="muted">{t.columns.length} 字段</span>
              </label>
            ))}
          </div>
          {!tables.length && <p>请先导入 SQLite 结构或有效原生模型。</p>}
          <label>
            {status?.mode === "local" ? "本地轻量模型仅依据表字段，不使用业务背景；如需背景请主动选择在线模型。" : "可选：业务背景（也会发送；勿填写密钥、个人信息或业务记录）"}
            <textarea
              rows={3}
              maxLength={2000}
              value={status?.mode === "local" ? "" : instructions} disabled={status?.mode === "local" || busy || inFlight}
              onChange={(e) => {
                setInstructions(e.target.value);
                invalidate();
              }}
            />
          </label>
          <button
            onClick={() => void preview()}
            disabled={!selected.length || busy || inFlight}
          >
            <Icon name="eye" /> 预览发送内容（仅本机）
          </button>
        </fieldset>
        {configEdited && (
          <p className="warning-text">
            配置有未保存修改：仍可离线查看结构。以下预览只使用已保存配置；发送前必须保存并重新预览。
          </p>
        )}
        {plan && (
          <div className="ai-consent">
            {plan.readiness === "offline" && (
              <p className="warning-text">
                这是待发送内容模板，不是已启用服务的实际请求。
                {plan.blockingReasons.join("；")}
                。未联网，不能生成；完成配置后须重新预览并确认。
              </p>
            )}
            <h3>
              {plan.readiness === "sendable"
                ? plan.mode === "local" ? "3 · 确认后在本机生成" : "3 · 确认后才发送"
                : "3 · 仅本机离线预览（不可发送）"}
            </h3>
            <p>
              目标：<code>{plan.endpoint || "尚未选择服务地址，不会发送"}</code>
              <br />
              模型：{plan.model || "尚未填写；模板未包含 model 字段"}；
              {plan.tableCount} 次请求，{plan.columnCount} 字段，
              {plan.requestBytes} 字节。预览有效 5
              分钟、一次使用；项目或配置变化须重新确认。
            </p>
            <p className="muted">
              请求摘要 SHA256：<code>{plan.payloadSha256}</code>
            </p>
            {plan.requests.map((r, i) => (
              <details key={r.tableId}>
                <summary>请求 {i + 1} · 完整 JSON 正文（不含鉴权头）</summary>
                <pre>{JSON.stringify(JSON.parse(r.body), null, 2)}</pre>
              </details>
            ))}
            <label className="checkbox">
              <input
                type="checkbox"
                disabled={plan.readiness !== "sendable" || configEdited}
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
              />
              {plan.mode === "local"
                ? "我已检查完整内容，同意仅使用本机内置模型生成待审核草稿，了解模型可能出错。"
                : "我已检查完整请求，有权向上述服务发送这些结构与背景，了解模型可能产生费用及错误，并同意本次发送。"}
            </label>
            <button
              className="primary"
              disabled={
                !consent ||
                busy ||
                inFlight ||
                configEdited ||
                plan.readiness !== "sendable"
              }
              onClick={() => void start()}
            >
              <Icon name="play" /> 同意并生成独立草稿
            </button>
          </div>
        )}
      </section>
      <section className="panel">
        <div className="section-title">
          <h2>
            <Icon name="history" /> 本地任务记录
          </h2>
          <span>没有自动重试</span>
        </div>
        <p className="muted">
          进度按已完成的表统计，不是伪造百分比。本地模式取消会停止自有引擎；在线模式取消仅停止等待，不能撤回服务端数据或费用。关闭应用可能中断，重开不会自动续传。
        </p>
        {!jobs.length && <p>尚未发起任务；配置和预览不会调用模型。</p>}
        {jobs.map((job) => (
          <article className="ai-job" key={job.id}>
            <strong>{labels[job.status]}</strong> · {job.completedTables}/
            {job.tableTotal} 张表 · {job.model}
            <br />
            <small>
              源项目 {job.sourceProjectId.slice(0, 8)} · 任务{" "}
              {job.id.slice(0, 8)} · 修订 {job.sourceRevision}
            </small>
            {job.status === "running" && (
              <p role="status">
                {job.stage === "requesting"
                  ? "等待服务返回（有超时，不自动重试）"
                  : job.stage === "validating"
                    ? "校验输出格式与逐字段覆盖"
                    : "本地提交草稿，暂不可取消"}
              </p>
            )}
            {job.status === "failed" && (
              <p role="alert" className="warning-text">
                {job.message} [{job.errorCode}]
              </p>
            )}
            {job.status === "interrupted" && (
              <p>上次进程中断。未自动重试，请检查服务端状态后重新预览发送。</p>
            )}
            {job.status === "cancelled" && (
              <p>未提交本轮草稿；已发生的服务端费用可能无法撤回。</p>
            )}
            {active(job) && (
              <button
                disabled={
                  busy ||
                  job.status === "cancelling" ||
                  (job.status === "running" && job.stage === "saving")
                }
                onClick={async () => {
                  const r = await call({ kind: "ai.cancel", id: job.id });
                  if (r?.kind === "ai.job")
                    setJobs((previous) =>
                      previous.map((j) => (j.id === job.id ? r.job : j)),
                    );
                }}
              >
                取消等待
              </button>
            )}
            {job.status === "succeeded" && (
              <>
                <p>
                  模型服务已返回，格式校验通过。内容仍需逐项人工审核；不是正确性或企业合规认证。
                </p>
                <button
                  className="primary"
                  onClick={() => onOpenResult(job.resultProjectId)}
                >
                  打开草稿，审核与编辑
                </button>
              </>
            )}
          </article>
        ))}
      </section>
    </div>
  );
}
