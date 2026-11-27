import { isDesktopAction } from "../core/desktop-actions.js";
import {AssistancePanel} from "./AssistancePanel.js";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MAX_FILE_BYTES, tablesOf } from "../core/model.js";
import type { Project, ProjectSummary, Term } from "../core/model.js";
import type { Command, Reply } from "../core/protocol.js";
import type { ApplicationHealthReport } from "../core/health-contracts.js";
import { execute, encodeFile, mode } from "./bridge.js";
import { DeliveryWorkspace } from "./DeliveryWorkspace.js";
import { MappingWorkspace } from "./MappingWorkspace.js";
import { AIWorkspace } from "./AIWorkspace.js";
import { HealthPanel } from "./HealthPanel.js";
import "./style.css";
import { Icon } from "./Icon.js";
import { parseWorkbenchAddress, workbenchHash, type WorkbenchView } from "./address.js";
import { phraseWrap } from "./phrase-wrap.js";
import type { IconName } from "./Icon.js";
import { AboutPanel } from "./AboutPanel.js";
import { product } from "./product.js";
import type { ActivityEntry, TermDraft } from "../core/workspace-state.js";

type View = WorkbenchView;
type Draft = Pick<
  Extract<Command, { kind: "edit" }>,
  "name" | "description" | "attributes" | "reviewed"
>;
type Modal = { kind: "create" } | { kind: "import"; file: File } | null;
const sourceNames = {
  empty: "空白项目",
  sqlite: "SQLite 结构",
  native: "原生模型",
  demo: "合成演示",
  ai: "AI 生成（历史来源）",
};
const views: { id: View; label: string; icon: IconName }[] = [
  { id: "catalog", icon: "table", label: "项目与数据源" },
  { id: "terms", icon: "symbol-class", label: "本体术语" },
  { id: "advanced", icon: "symbol-namespace", label: "业务对象" },
  { id: "relations", icon: "references", label: "关系审核" },
  { id: "delivery", icon: "export", label: "导出交付" },
];
const formatDate = (value: string) =>
  new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
export function Workbench() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]),
    [issues, setIssues] = useState<
      { id: string; message: string; recoverable: boolean }[]
    >([]);
  const [project, setProject] = useState<Project | null>(null),
    [view, setView] = useState<View>("projects");
  const [termId, setTermId] = useState(""),
    [tableId, setTableId] = useState(""),
    [attributeId, setAttributeId] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null),
    [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState("");
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(
      null,
    ),
    [health, setHealth] = useState<ApplicationHealthReport | null>(null);
  const [modal, setModal] = useState<Modal>(null),
    [name, setName] = useState(""),
    [localConsent, setLocalConsent] = useState(false),
    [guide, setGuide] = useState(false);
  const [query, setQuery] = useState("");
  const [about, setAbout] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [recovery, setRecovery] = useState<(TermDraft & { stale: boolean }) | null>(null);
  const [assistant,setAssistant]=useState<{kind:'definition';termId:string;attributeId:string}|{kind:'rules'}|null>(null);
  const [density,setDensity]=useState('comfortable'),[fontSize,setFontSize]=useState('standard'),[inspectorOpen,setInspectorOpen]=useState(true);
  const fileInput = useRef<HTMLInputElement>(null);
  const tables = project ? tablesOf(project.model) : [],
    terms = project?.model.semantic_layer.terms ?? [];
  const term = terms.find((t) => t.id === termId),
    table = tables.find((t) => t.id === tableId);
  const columnMap = new Map(
    tables.flatMap((t) =>
      t.columns.map((c) => [c.id, { ...c, tableName: t.name }]),
    ),
  );
  const pending = terms.length - (project?.reviewedTermIds.length ?? 0);
  const say = (text: string, error = false) => setNotice({ text, error });
  const canLeave = () =>
    !dirty || window.confirm("有未保存修改。放弃修改并继续吗？");
  function closeProject() {
    if (!canLeave()) return;
    syncAddress(null, "projects");
    setProject(null);
    setView("projects");
    setDirty(false);
    setDraft(null);
    setTermId("");
    setRecovery(null);
  }
  async function openActivity() {
    const r = await execute({ kind: "activity.list" });
    if (r.ok && r.value.kind === "activity") setActivity(r.value.entries);
    else if (!r.ok) say(r.message, true);
    setActivityOpen(true);
  }
  async function offerRecovery(p: Project) {
    const r = await execute({ kind: "draft.get", projectId: p.id });
    if (r.ok && r.value.kind === "draft" && r.value.draft) {
      setRecovery({
        ...r.value.draft,
        stale: r.value.draft.projectRevision !== p.revision,
      });
    } else setRecovery(null);
  }
  async function restoreDraft() {
    if (!recovery || !project || recovery.stale) return;
    const term = project.model.semantic_layer.terms.find((t) => t.id === recovery.termId);
    if (!term) {
      await execute({ kind: "draft.clear", projectId: project.id });
      setRecovery(null);
      say("未保存草稿对应的术语已不存在，已丢弃该草稿。", true);
      return;
    }
    setTermId(recovery.termId);
    setDraft({
      name: recovery.name,
      description: recovery.description,
      reviewed: recovery.reviewed,
      attributes: recovery.attributes,
    });
    setDirty(true);
    setView("terms");
    syncAddress(project, "terms");
    setRecovery(null);
    say("已恢复中断前未保存的编辑，请核对后保存。");
  }
  async function discardDraft() {
    if (project) await execute({ kind: "draft.clear", projectId: project.id });
    setRecovery(null);
  }
  async function run(command: Command, label: string): Promise<Reply | null> {
    setBusy(label);
    setNotice(null);
    try {
      const r = await execute(command);
      if (!r.ok) {
        say(`${r.message} [${r.code}]`, true);
        return null;
      }
      return r.value;
    } finally {
      setBusy("");
    }
  }
  async function refresh() {
    const r = await execute({ kind: "list" });
    if (r.ok && r.value.kind === "projects") {
      setProjects(r.value.projects);
      setIssues(r.value.issues);
      return r.value.projects;
    }
    if (!r.ok) say(r.message, true);
    return [];
  }
  function loadTerm(t: Term, p: Project) {
    setTermId(t.id);
    setDraft({
      name: t.name,
      description: t.description,
      reviewed: p.reviewedTermIds.includes(t.id),
      attributes: t.columns_attributes.map((a) => ({
        id: a.id,
        name: a.name,
        description: a.description,
      })),
    });
    setDirty(false);
    setAttributeId(t.columns_attributes[0]?.id??"");
  }
  function syncAddress(p: Project | null, next: View) {
    window.history.replaceState(window.history.state, "", workbenchHash(p && next !== "projects" ? p.id : null, next));
  }
  function accept(p: Project, next: View = "terms") {
    syncAddress(p, next);
    setProject(p);
    setView(next);
    setTableId(tablesOf(p.model)[0]?.id ?? "");
    setQuery("");
    setDirty(false);
    setDraft(null);
    setTermId("");
    if (p.model.semantic_layer.terms[0])
      loadTerm(p.model.semantic_layer.terms[0], p);
    void refresh();
    void offerRecovery(p);
  }
  async function open(id: string, next: View = "terms") {
    if (busy || !canLeave()) return;
    const r = await run({ kind: "open", id }, "打开项目");
    if (r?.kind === "project") accept(r.project, next);
  }
  function navigate(next: View) {
    if (!canLeave()) return;
    setView(next);
    syncAddress(project, next);
    setDirty(false);
    setQuery("");
    if (next === "terms" && project && term) loadTerm(term, project);
  }
  function chooseTerm(t: Term) {
    if (!project || !canLeave()) return;
    loadTerm(t, project);
    setView("terms");
    syncAddress(project, "terms");
    setQuery("");
  }
  function chooseTable(id: string) {
    if (!canLeave()) return;
    setTableId(id);
    setDirty(false);
    setView("catalog");
    syncAddress(project, "catalog");
    setQuery("");
  }
  function patch(value: Partial<Draft>) {
    if (draft) {
      setDraft({ ...draft, ...value });
      setDirty(true);
    }
  }
  function editAttribute(
    id: string,
    value: { name?: string; description?: string },
  ) {
    if (draft)
      patch({
        reviewed: false,
        attributes: draft.attributes.map((a) =>
          a.id === id ? { ...a, ...value } : a,
        ),
      });
  }
  function newProject() {
    if (canLeave()) {
      setName("");
      setModal({ kind: "create" });
    }
  }
  function pickFile(file?: File) {
    if (!file || !canLeave()) return;
    if (file.size > MAX_FILE_BYTES) {
      say("文件超过 20 MiB；原生模型上限为 4 MiB。", true);
      return;
    }
    setName(file.name.replace(/\.[^.]+$/, "").slice(0, 80));
    setLocalConsent(false);
    setModal({ kind: "import", file });
  }
  async function create() {
    if (!modal || !name.trim()) return;
    if (
      projects.some((p) => p.name === name.trim()) &&
      !window.confirm(
        "已有同名项目。仍创建独立项目吗？不会覆盖，可通过项目编号区分。",
      )
    )
      return;
    let r: Reply | null = null;
    if (modal.kind === "create")
      r = await run({ kind: "create", name: name.trim() }, "创建项目");
    else {
      if (!localConsent) return;
      setBusy("读取所选文件");
      try {
        const content = await encodeFile(modal.file);
        r = await run(
          {
            kind: "import",
            name: name.trim(),
            filename: modal.file.name,
            content,
          },
          "解析结构（时限 10 秒）",
        );
      } catch {
        setBusy("");
        say("无法读取所选文件，请重新选择。", true);
      }
    }
    if (r?.kind === "project") {
      accept(r.project);
      setModal(null);
      say("已新建并保存项目，未覆盖现有项目。");
    }
  }
  async function demo() {
    if (!canLeave()) return;
    const r = await run({ kind: "demo" }, "创建合成演示");
    if (r?.kind === "project") accept(r.project);
  }
  async function save() {
    if (!project || !draft || !termId || busy || !dirty) return;
    const r = await run(
      {
        kind: "edit",
        id: project.id,
        revision: project.revision,
        termId,
        ...draft,
      },
      "保存本地修改",
    );
    if (r?.kind === "project") {
      setProject(r.project);
      const t = r.project.model.semantic_layer.terms.find(
        (t) => t.id === termId,
      );
      if (t) loadTerm(t, r.project);
      void refresh();
      say("已保存到本机。审核标记只在当前项目内有效。");
      void execute({ kind: "draft.clear", projectId: r.project.id });
    }
  }
  async function exportModel() {
    if (!project || busy) return;
    if (dirty) {
      say("请先保存修改，再导出已保存的模型。", true);
      return;
    }
    if (
      pending &&
      !window.confirm(
        `仍有 ${pending} 个术语未审核。导出不包含本地审核记录，继续吗？`,
      )
    )
      return;
    const r = await run({ kind: "export", id: project.id }, "准备原生模型导出");
    if (r?.kind === "export") {
      const url = URL.createObjectURL(
        new Blob([r.text], { type: "application/yaml;charset=utf-8" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = r.filename;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      say(
        `${mode === "desktop" ? "已请求系统另存为" : "已准备浏览器下载"}；排除 ${r.excludedSampleValues} 个样本值。文件仍含业务定义，请妥善保管并确认保存完成。`,
      );
    }
  }
  async function backupProject() {
    if (!project || busy || dirty) return;
    const r = await run({ kind: "project.backup", id: project.id }, "准备完整项目备份");
    if (r?.kind !== "export") return;
    const url = URL.createObjectURL(new Blob([r.text], { type: "application/json;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url; link.download = r.filename; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    say("已请求保存完整项目备份，包含审核与变化记录；请确认文件保存完成。");
  }
  useEffect(() => {
    void (async () => {
      const list = await refresh();
      const { projectId, view: requested } = parseWorkbenchAddress(location.hash);
      if (projectId && list.some((p) => p.id === projectId))
        void open(projectId, requested === "projects" ? "terms" : requested);
      else if (projectId) say("地址中的项目不在当前项目库。请核对项目编号和运行模式，或从项目列表打开。", true);
      const [healthResult, prefsResult] = await Promise.all([
        execute({ kind: "app.health" }),
        execute({ kind: "prefs.get" }),
      ]);
      let firstRun = false;
      if (healthResult.ok && healthResult.value.kind === "app.health") {
        setHealth(healthResult.value.report);
        firstRun = healthResult.value.report.firstRun;
        if (healthResult.value.report.status === "blocked") setView("diagnostics");
      }
      const dismissed =
        prefsResult.ok &&
        prefsResult.value.kind === "prefs" &&
        prefsResult.value.prefs.guideDismissed;
      if (!dismissed && (firstRun || list.length === 0) && !projectId) setGuide(true);
    })();
  }, []);
  useEffect(() => {
    const onHashChange = () => {
      const { projectId, view: next } = parseWorkbenchAddress(window.location.hash);
      if ((projectId ?? null) === (project?.id ?? null) && (projectId ? next === view : view === "projects")) return;
      if (busy) return;
      if (!canLeave()) {
        syncAddress(project, view);
        return;
      }
      if (!projectId) {
        setProject(null);
        setView("projects");
        setDirty(false);
        setDraft(null);
        setTermId("");
        return;
      }
      if (project?.id === projectId) {
        setView(next);
        setDirty(false);
        setQuery("");
        if (next === "terms" && term) loadTerm(term, project);
        return;
      }
      void run({ kind: "open", id: projectId }, "打开项目").then((r) => {
        if (r?.kind === "project") accept(r.project, next);
      });
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [project, view, dirty, busy, term]);
  useEffect(() => {
    const leave = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", leave);
    return () => window.removeEventListener("beforeunload", leave);
  }, [dirty]);
  useEffect(() => {
    document.title = `${dirty ? "* " : ""}${project ? project.name + " — " : ""}语义工作台`;
  }, [dirty, project?.name]);
  useEffect(() => {
    if (!project || !draft || !dirty || !termId) return;
    const timer = window.setTimeout(() => {
      void execute({
        kind: "draft.save",
        projectId: project.id,
        projectRevision: project.revision,
        termId,
        ...draft,
      });
    }, 800);
    return () => window.clearTimeout(timer);
  }, [project?.id, project?.revision, termId, draft, dirty]);
  useEffect(() => window.ontology?.onDesktopAction?.((action) => {
    if (!isDesktopAction(action) || busy || modal || about || assistant) return;
    switch (action) {
      case "new": newProject(); break;
      case "import": fileInput.current?.click(); break;
      case "save": if (dirty && draft && project && view === "terms") void save(); break;
      case "export": if (project && !dirty) void exportModel(); break;
      case "backup": if (project && !dirty) void backupProject(); break;
      case "search": document.querySelector<HTMLInputElement>(".grid-search input, input.grid-search")?.focus(); break;
      case "inspector": setInspectorOpen((open) => !open); break;
      case "about": setAbout(true); break;
      case "close": closeProject(); break;
      case "activity": void openActivity(); break;
      case "projects": case "diagnostics": navigate(action); break;
      case "catalog": case "terms": case "advanced": case "relations": case "delivery":
        if (project) navigate(action);
        break;
      default: { const unreachable: never = action; return unreachable; }
    }
  }), [busy, modal, dirty, draft, project, termId, view, about, assistant]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (about || assistant || !(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (
        !["n", "o", "s"].includes(key) &&
        !((key === "e" || key === "s" || key === "p") && e.shiftKey)
      )
        return;
      e.preventDefault();
      if (busy) return;
      if (key === "n") newProject();
      if (key === "o") fileInput.current?.click();
      if (key === "s" && e.shiftKey) void backupProject();
      else if (key === "s") void save();
      if (key === "e") void exportModel();
      if (key === "p" && e.shiftKey) navigate("projects");
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [busy, dirty, draft, project, termId, about, assistant]);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Element &&
        !event.target.closest(".desktop-menu")
      )
        closeMenus();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  function closeMenus() {
    document
      .querySelectorAll<HTMLDetailsElement>(".desktop-menu")
      .forEach((d) => {
        d.open = false;
      });
  }
  function menuAction(action: () => void) {
    closeMenus();
    action();
  }
  const visibleAttributes =
    term && draft
      ? draft.attributes.filter((a) => {
          const original = term.columns_attributes.find((t) => t.id === a.id);
          const column = columnMap.get(original?.column_id ?? "");
          return `${a.name} ${column?.name ?? ""}`
            .toLowerCase()
            .includes(query.toLowerCase());
        })
      : [];
  const visibleAttributeId = visibleAttributes.some((a) => a.id === attributeId)
    ? attributeId
    : "";
  const sourceColumn = visibleAttributeId
    ? columnMap.get(
        term?.columns_attributes.find((a) => a.id === visibleAttributeId)
          ?.column_id ?? "",
      )
    : undefined;
  const shellRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = shellRef.current;
    if (!root) return;
    const update = () => {
      const heading = headingRef.current;
      const subnav = root.querySelector(".modeling-subnav");
      const commands = root.querySelector(".review-commands");
      const appearance = root.querySelector(".appearance-menu");
      const bottoms = [heading, subnav, commands, appearance].map(
        (el) => el?.getBoundingClientRect().bottom ?? 0,
      );
      const top = Math.max(...bottoms, 48);
      const px = `${Math.round(top)}px`;
      root.style.setProperty("--inspector-overlay-top", px);
      const inspector = root.querySelector(".context-inspector") as HTMLElement | null;
      if (inspector && getComputedStyle(inspector).position === "fixed") {
        inspector.style.top = px;
      } else if (inspector) {
        inspector.style.top = "";
      }
    };
    update();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(update) : null;
    observer?.observe(root);
    for (const el of [
      headingRef.current,
      root.querySelector(".modeling-subnav"),
      root.querySelector(".review-commands"),
      root.querySelector(".appearance-menu"),
    ]) {
      if (el) observer?.observe(el);
    }
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [view, inspectorOpen, density, fontSize, project?.id, draft?.name]);
  const productVersion = health?.version ?? product.version;
  return (
    <div ref={shellRef} className={`desktop-app task-first refined-workbench ${mode === "desktop" ? "native-desktop" : "preview-shell"} ${density} ${fontSize}`}>
      {assistant&&project&&<AssistancePanel project={project} target={assistant} onClose={()=>setAssistant(null)} onProject={p=>{setProject(p);const t=p.model.semantic_layer.terms.find(t=>t.id===termId);if(t){loadTerm(t,p);setAttributeId(assistant.kind==='definition'?assistant.attributeId:attributeId);}void refresh();}} onLocate={(tid,aid)=>{const t=project.model.semantic_layer.terms.find(t=>t.id===tid);if(t){chooseTerm(t);setAttributeId(aid);}setAssistant(null);}}/>}
      <header className="desktop-menubar">
        <strong className="app-brand">
          <Icon name="project" /> 语义工作台
        </strong>
        <details className="desktop-menu">
          <summary>
            <Icon name="files" /> 文件(F)
          </summary>
          <div role="menu">
            <button onClick={() => menuAction(newProject)}>
              <Icon name="add" /> 新建项目 <kbd>Ctrl+N</kbd>
            </button>
            <button
              onClick={() => menuAction(() => fileInput.current?.click())}
            >
              <Icon name="folder-opened" /> 导入 / 恢复项目 <kbd>Ctrl+O</kbd>
            </button>
            <hr />
            <button
              disabled={!project || dirty || !!busy}
              onClick={() => menuAction(() => void exportModel())}
            >
              <Icon name="export" /> 导出本体 YAML <kbd>Ctrl+Shift+E</kbd>
            </button>
            <button
              disabled={!project || dirty || !!busy}
              onClick={() => menuAction(() => void backupProject())}
            >
              <Icon name="save" /> 完整项目备份 <kbd>Ctrl+Shift+S</kbd>
            </button>
            <button
              disabled={!project}
              onClick={() => menuAction(() => closeProject())}
            >
              <Icon name="close" /> 关闭当前项目
            </button>
          </div>
        </details>
        <details className="desktop-menu">
          <summary>
            <Icon name="edit" /> 编辑(E)
          </summary>
          <div role="menu">
            <button
              disabled={!dirty || !!busy}
              onClick={() => menuAction(() => void save())}
            >
              <Icon name="save" /> 保存修改 <kbd>Ctrl+S</kbd>
            </button>
            <button
              disabled={!draft || view !== "terms"}
              onClick={() =>
                menuAction(() => patch({ reviewed: !draft?.reviewed }))
              }
            >
              <Icon name="checklist" /> 切换当前术语审核标记
            </button>
          </div>
        </details>
        <details className="desktop-menu">
          <summary>
            <Icon name="table" /> 视图(V)
          </summary>
          <div role="menu">
            <button onClick={() => menuAction(() => navigate("projects"))}>
              <Icon name="files" /> 项目列表
            </button>
            {views.map((v) => (
              <button
                disabled={!project}
                key={v.id}
                onClick={() => menuAction(() => navigate(v.id))}
              >
                <Icon name={v.icon} /> {v.label}
              </button>
            ))}
          </div>
        </details>
        <details className="desktop-menu">
          <summary>
            <Icon name="question" /> 帮助(H)
          </summary>
          <div role="menu">
            <button onClick={() => menuAction(() => setGuide(!guide))}>
              <Icon name="book" /> 显示 / 收起入门向导
            </button>
            <button onClick={() => menuAction(() => setAbout(true))}>
              <Icon name="info" /> 使用指南与关于
            </button>
            <button onClick={() => menuAction(() => void openActivity())}>
              <Icon name="history" /> 最近操作与故障
            </button>
            <button onClick={() => menuAction(() => navigate("diagnostics"))}>
              <Icon name="settings-gear" /> 系统与诊断
            </button>
          </div>
        </details>
        <div className="desktop-toolbar" role="toolbar" aria-label="项目命令">
          <button disabled={!!busy} onClick={newProject} title="新建项目 Ctrl+N"><Icon name="add"/>新建</button>
          <button disabled={!!busy} onClick={()=>fileInput.current?.click()} title="导入或恢复 Ctrl+O"><Icon name="folder-opened"/>导入</button>
          <details className="desktop-menu"><summary aria-label="更多项目操作"><Icon name="ellipsis"/></summary><div role="menu">
            <button disabled={!!busy} onClick={()=>menuAction(()=>void demo())}><Icon name="beaker"/>合成演示（非模型）</button>
            <button disabled={!project||dirty||!!busy} onClick={()=>menuAction(()=>void exportModel())}><Icon name="export"/>导出本体 YAML</button>
            <button disabled={!project||dirty||!!busy} onClick={()=>menuAction(()=>void backupProject())}><Icon name="save"/>完整项目备份</button>
          </div></details>
        </div>
        <span className="dev-caption" title={`未签名测试版 ${productVersion}；Windows 原生验收尚未完成`}><span className="dev-caption-full">{mode === "desktop" ? "测试版" : "开发候选"} {productVersion}</span><span className="dev-caption-short">{productVersion}</span></span>
      </header>
      <input
        ref={fileInput}
        className="visually-hidden"
        type="file"
        accept=".sqlite,.sqlite3,.db,.yaml,.yml,.json,.owproject"
        aria-label="选择本地模型或数据库文件"
        onChange={(e) => {
          pickFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <div className={`desktop-workspace ${inspectorOpen&&(view==="terms"||view==="catalog"||view==="delivery"||view==="ai")?"has-inspector":"inspector-closed"}`}>
        <aside className="project-explorer">
          <div className="explorer-main">
          <div className="active-project-switch"><label>工作项目<select aria-label="当前项目切换" title={project?.name??"选择本地项目"} value={project?.id??''} onChange={e=>{if(e.target.value)void open(e.target.value,'terms');}}><option value="">选择本地项目</option>{projects.map(p=><option value={p.id} key={p.id}>{p.name} · {p.id.slice(0,8)}</option>)}</select></label>{project&&<p className="project-full-name" title={project.name}>{phraseWrap(project.name)}</p>}<div className="project-switch-meta"><span>{project?`修订 ${project.revision} · ${project.id.slice(0,8)}`:'本机独立项目库'}</span><button title="查看所有项目" aria-label="查看所有项目" onClick={()=>navigate('projects')}><Icon name="files"/></button></div></div>
          <nav className="task-navigation" aria-label="项目阶段">
            <button aria-current={view==='projects'||view==='catalog'?'page':undefined} className={view==='projects'||view==='catalog'?'current':''} onClick={()=>navigate(project?'catalog':'projects')}><Icon name="database"/>项目与数据源</button>
            <button disabled={!project} aria-current={['terms','advanced','ai'].includes(view)?'page':undefined} className={['terms','advanced','ai'].includes(view)?'current':''} onClick={()=>navigate('terms')}><Icon name="symbol-namespace"/>本体建模</button>
            <button disabled={!project} aria-current={view==='relations'?'page':undefined} className={view==='relations'?'current':''} onClick={()=>navigate('relations')}><Icon name="references"/>关系审核</button>
            <button disabled={!project} aria-current={view==='delivery'?'page':undefined} className={view==='delivery'?'current':''} onClick={()=>navigate('delivery')}><Icon name="export"/>导出交付</button>
          </nav>
          <div className="explorer-scroll">
            {project&&view==='catalog'&&<><div className="tree-caption">来源数据表 <span>{tables.length}</span></div>{tables.length===0&&<p className="tree-empty">此项目还没有来源表。导入结构后会显示在这里。</p>}{tables.map(t=><button className={`tree-row leaf ${tableId===t.id?'selected':''}`} key={t.id} title={t.name} onClick={()=>chooseTable(t.id)}><Icon name="table"/><span className="tree-name">{t.name}</span><small>{t.columns.length}</small></button>)}</>}
            {project&&['terms','advanced','ai'].includes(view)&&<><div className="tree-caption">业务术语 <span>{terms.length}</span></div>{terms.length===0&&<p className="tree-empty">导入结构或用本地模型生成术语后，在这里逐项审核。</p>}{terms.map(t=><button className={`tree-row leaf ${termId===t.id&&view==='terms'?'selected':''}`} key={t.id} title={`${t.name} · ${project.reviewedTermIds.includes(t.id)?'已审核':'待审核'}`} onClick={()=>chooseTerm(t)}><Icon name={project.reviewedTermIds.includes(t.id)?'pass':'circle-outline'}/><span className="tree-name">{t.name||'未命名术语'}</span><span className="visually-hidden">{project.reviewedTermIds.includes(t.id)?'已审核':'待审核'}</span></button>)}</>}
            {project&&view==='relations'&&<div className="navigation-context"><h2>核对依据，再作判断</h2><p>{phraseWrap("先完成对象与标识键审核。")}</p><p>{phraseWrap("再逐项接受或拒绝关系候选。")}</p><button onClick={()=>navigate('advanced')}>业务对象与标识键<Icon name="chevron-right"/></button></div>}
            {project&&view==='delivery'&&<div className="navigation-context"><h2>保留完整工作成果</h2><p>{phraseWrap("本体文件供下游使用。")}</p><p>{phraseWrap("项目备份会保留审核状态，以及本地变化记录。")}</p></div>}
          </div>
          </div>
          <div className="explorer-footer"><button onClick={()=>navigate('diagnostics')}><Icon name="settings-gear"/>系统诊断</button><span>{mode==='desktop'?'桌面本机库':'浏览器独立验收库'}</span></div>
        </aside>
        <main className="modeling-pane">
          <div className="task-view-heading" ref={headingRef}><div className="workspace-title"><span className="section-label">{view==='terms'?'本体建模 / 术语':view==='advanced'?'本体建模 / 业务对象':view==='ai'?'本体建模 / 模型与生成':'项目工作区'}</span><h1 title={view==='terms'?draft?.name:undefined}>{view==='terms'&&draft?draft.name:({projects:'本地项目',catalog:'项目与数据源',terms:'本体建模',advanced:'业务对象与标识键',relations:'关系审核',delivery:'导出交付',ai:'模型与术语生成',diagnostics:'系统与诊断'})[view]}</h1></div><div className="task-view-actions">{view==='terms'&&term&&draft&&<div className="review-commands"><label className="check-row"><input type="checkbox" checked={draft.reviewed} onChange={e=>patch({reviewed:e.target.checked})}/>我已人工审核此术语与字段</label><span className={dirty?'save-dirty':'save-clean'}><Icon name={dirty?'circle-filled':'check'}/>{dirty?'更改尚未保存':'已保存'}</span><button className="primary" disabled={!dirty||!!busy||!draft.name.trim()||draft.attributes.some(a=>!a.name.trim())} onClick={()=>void save()}><Icon name="save"/>保存修改</button></div>}<details className="appearance-menu"><summary><Icon name="settings-gear"/>显示选项</summary><div>{(view==='terms'||view==='catalog'||view==='delivery'||view==='ai'||view==='relations'||view==='advanced')&&<button onClick={()=>setInspectorOpen(!inspectorOpen)}>{inspectorOpen?'收起详情':'显示详情'}</button>}<label>信息密度<select aria-label="信息密度" value={density} onChange={e=>setDensity(e.target.value)}><option value="comfortable">舒适</option><option value="compact">紧凑</option></select></label><label>正文字号<select aria-label="正文字号" value={fontSize} onChange={e=>setFontSize(e.target.value)}><option value="standard">14px</option><option value="large">15px</option></select></label></div></details></div></div>
          {project&&['terms','advanced','ai'].includes(view)&&<nav className="modeling-subnav" aria-label="建模任务"><button aria-current={view==='terms'?'page':undefined} className={view==='terms'?'current':''} onClick={()=>navigate('terms')}>术语与字段</button><button aria-current={view==='advanced'?'page':undefined} className={view==='advanced'?'current':''} onClick={()=>navigate('advanced')}>业务对象</button><button aria-current={view==='ai'?'page':undefined} className={view==='ai'?'current':''} onClick={()=>navigate('ai')}><Icon name="sparkle"/>模型生成</button></nav>}
          {notice && (
            <div
              role={notice.error ? "alert" : "status"}
              className={`inline-notice ${notice.error ? "error" : ""}`}
            >
              <Icon name={notice.error ? "error" : "info"} />
              <span>{notice.text}</span>
              <button aria-label="关闭提示" onClick={() => setNotice(null)}>
                <Icon name="close" />
              </button>
            </div>
          )}
          {busy && (
            <div role="status" className="operation-state">
              <Icon name="loading" spin /> {busy}…{" "}
              {busy.includes("解析")
                ? "解析超时会终止，不覆盖原项目。"
                : "正在执行本地操作。"}
            </div>
          )}
          {guide && (
            <section className="starter-strip" aria-label="入门向导">
              <div>
                <strong>{phraseWrap(health?.firstRun ? "欢迎使用语义工作台" : "入门向导")}</strong>
                <button
                  onClick={() => setGuide(false)}
                  aria-label="收起入门向导"
                >
                  <Icon name="close" />
                </button>
              </div>
              <ol>
                <li>{phraseWrap("新建空白项目，或导入 SQLite / 原生 YAML / 项目备份")}</li>
                <li>{phraseWrap("在“本体术语”中核对字段释义并保存人工审核")}</li>
                <li>{phraseWrap("在业务对象与关系页审核候选；到“导出交付”备份或导出")}</li>
              </ol>
              <p>
                {phraseWrap("基础功能无需密钥。合成演示不是模型推理。在线模型必须先预览再勾选同意。")}
              </p>
              <div className="starter-actions">
                <button onClick={newProject}><Icon name="add"/>新建项目</button>
                <button onClick={() => fileInput.current?.click()}><Icon name="folder-opened"/>导入文件</button>
                <button onClick={() => void demo()}><Icon name="beaker"/>打开合成演示</button>
                <button onClick={() => setAbout(true)}><Icon name="book"/>使用指南</button>
                <button
                  onClick={() => {
                    setGuide(false);
                    void execute({ kind: "prefs.set", guideDismissed: true });
                  }}
                >
                  不再在启动时显示
                </button>
              </div>
            </section>
          )}
          <div className={`document-content ${view==="relations"||view==="advanced"?"mapping-fill":""} ${view==="delivery"?"delivery-fill":""}`}>
            {view === "projects" && (
              <>
                <div className="document-heading">
                  <h1>项目列表</h1>
                  <span>
                    {projects.length} 个项目 ·{" "}
                    {mode === "desktop" ? "桌面库" : "浏览器独立验收库"}
                  </span>
                </div>
                <div className="table-scroll">
                  <table className="data-grid project-grid-table">
                    <thead>
                      <tr>
                        <th>项目名称</th>
                        <th>来源</th>
                        <th>表</th>
                        <th>术语 / 已审</th>
                        <th>编号</th>
                        <th>保存时间（中国标准时间）</th>
                      </tr>
                    </thead>
                    <tbody>
                      {projects.map((p) => (
                        <tr
                          key={p.id}
                          className={project?.id === p.id ? "is-selected" : ""}
                          onDoubleClick={() => void open(p.id)}
                        >
                          <td>
                            <button
                              className="cell-link"
                              onClick={() => void open(p.id)}
                            >
                              {p.name}
                            </button>
                          </td>
                          <td>{sourceNames[p.source]}</td>
                          <td>{p.tableCount}</td>
                          <td>
                            {p.termCount} / {p.reviewedCount}
                          </td>
                          <td>
                            <code>{p.id.slice(0, 8)}</code>
                          </td>
                          <td>{formatDate(p.updatedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!projects.length && (
                  <div className="workspace-empty first-run-empty">
                    <h2>{phraseWrap("本机还没有项目")}</h2>
                    <p>
                      {phraseWrap("三步开始：创建或导入结构，核对术语并保存审核，再导出或备份。无需配置环境或密钥。")}
                    </p>
                    <div className="starter-actions">
                      <button className="primary" onClick={newProject}><Icon name="add"/>新建空白项目</button>
                      <button onClick={() => fileInput.current?.click()}><Icon name="folder-opened"/>导入本地文件</button>
                      <button onClick={() => void demo()}><Icon name="beaker"/>打开合成演示</button>
                    </div>
                  </div>
                )}
                {issues.map((issue) => (
                  <div className="inline-notice error" key={issue.id}>
                    <span>
                      {issue.message} 项目 {issue.id.slice(0, 8)}
                    </span>
                    {issue.recoverable && (
                      <button
                        onClick={async () => {
                          if (
                            window.confirm("恢复上次备份？损坏原文件会保留。")
                          ) {
                            const r = await run(
                              { kind: "recover", id: issue.id },
                              "恢复项目",
                            );
                            if (r?.kind === "project") accept(r.project);
                          }
                        }}
                      >
                        恢复上次备份
                      </button>
                    )}
                  </div>
                ))}
              </>
            )}
            {view === "diagnostics" && <HealthPanel onChange={setHealth} />}
            {project && view === "catalog" && (
              <>
                <div className="document-heading">
                  <h1>数据结构</h1>
                  <label className="compact-select">
                    当前表
                    <select
                      value={tableId}
                      onChange={(e) => chooseTable(e.target.value)}
                    >
                      {tables.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {table ? (
                  <>
                    <div className="grid-caption">
                      <strong>{table.name}</strong>
                      <span>
                        {table.columns.length} 个字段 · {table.type} ·
                        只读来源结构
                      </span>
                    </div>
                    <div className="table-scroll">
                      <table className="data-grid">
                        <thead>
                          <tr>
                            <th>字段名</th>
                            <th>类型</th>
                            <th>主键</th>
                            <th>可空</th>
                            <th>唯一</th>
                            <th>来源注释</th>
                          </tr>
                        </thead>
                        <tbody>
                          {table.columns.map((c) => (
                            <tr key={c.id}>
                              <td>{c.name}</td>
                              <td>
                                <code>{c.type}</code>
                              </td>
                              <td>{table.pk.includes(c.name) ? "PK" : ""}</td>
                              <td>{c.is_nullable ? "是" : "否"}</td>
                              <td>{c.is_unique ? "是" : "否"}</td>
                              <td className="wrap-cell">
                                {c.description || "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <div className="workspace-empty">
                    <p>此项目尚无结构。导入文件会创建独立新项目。</p>
                    <button onClick={() => fileInput.current?.click()}>
                      导入结构
                    </button>
                  </div>
                )}
              </>
            )}
            {project && view === "terms" && (
              <>
                <div className="field-list-toolbar"><span>{draft?.attributes.length??0} 个字段 <span className={`review-tag ${draft?.reviewed&&!dirty?'reviewed':''}`}>{draft?.reviewed?(dirty?'审核标记待保存':'已人工审核'):(dirty?'更改待审核':'待人工审核')}</span></span><div><input className="grid-search" aria-label="筛选字段属性" placeholder="搜索字段或业务名称" value={query} onChange={e=>setQuery(e.target.value)}/><button disabled={dirty||!!busy} title={dirty?'请先保存修改':'确定性规则：检查缺失释义与同术语内重名'} onClick={()=>setAssistant({kind:'rules'})}><Icon name="checklist"/>规则审查</button></div></div>
                {term && draft ? (
                  <>
                    <div className="table-scroll">
                      <table className="data-grid editable-grid">
                        <colgroup><col style={{width:'35%'}}/><col style={{width:'52%'}}/><col style={{width:'13%'}}/></colgroup>
                        <thead><tr><th>字段 / 业务名称</th><th>业务释义</th><th>类型</th></tr></thead>
                        <tbody>
                          {visibleAttributes
                            .map((a) => {
                              const original = term.columns_attributes.find(
                                  (t) => t.id === a.id,
                                ),
                                c = columnMap.get(original?.column_id ?? "");
                              return (
                                <tr
                                  key={a.id}
                                  className={
                                    visibleAttributeId === a.id ? "is-selected" : ""
                                  }
                                  onClick={() => setAttributeId(a.id)}
                                  onFocus={() => setAttributeId(a.id)}
                                >
                                  <td><button className="field-select" aria-pressed={visibleAttributeId===a.id} onClick={()=>{setAttributeId(a.id);setInspectorOpen(true);}}><strong>{a.name||'未命名属性'}</strong><span className="source-label">{c?`${c.tableName}.${c.name}`:'未映射字段'}</span></button></td>
                                  <td><p className="definition-preview" title={a.description}>{a.description||'尚无释义，选择字段补充定义'}</p></td>
                                  <td><span className="type-label">{c?.type||'—'}</span></td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                    {draft.attributes.length>0&&visibleAttributes.length===0&&<div className="filter-empty" role="status"><Icon name="search"/><strong>没有匹配的字段</strong><p>试试物理字段名或业务名称。</p><button onClick={()=>setQuery('')}>清除筛选</button></div>}
                    {draft.attributes.length===0&&<div className="filter-empty" role="status"><strong>这个术语还没有字段映射</strong><p>可检查来源结构，或在模型生成中建立新的独立草稿。</p></div>}
                    <div className="grid-footnote">选择字段，在详情面板中编辑。修改释义后需重新审核当前术语。</div>
                  </>
                ) : (
                  <div className="workspace-empty">
                    <p>
                      尚无术语。导入结构会建立明确标注的规则映射草稿，或使用内置模型生成待审核建议。
                    </p>
                    <button onClick={() => navigate("ai")}>打开 AI 生成</button>
                  </div>
                )}
              </>
            )}
            {project && view === "delivery" && <DeliveryWorkspace project={project} busy={!!busy || dirty} onExport={() => void exportModel()} onBackup={() => void backupProject()} onImport={() => fileInput.current?.click()}/>}
            {project && (view === "relations" || view === "advanced") && (
              <MappingWorkspace key={project.id+view} project={project} mode={view==="relations"?"relations":"objects"} inspectorOpen={inspectorOpen} onToggleInspector={()=>setInspectorOpen(open=>!open)} onChange={p=>{setProject(p);void refresh();}} />
            )}
            {project && view === "ai" && (
              <AIWorkspace
                key={project.id}
                project={project}
                onOpenResult={(id) => {
                  void open(id, "terms");
                }}
              />
            )}
          </div>
        </main>
        {inspectorOpen&&(view==='terms'||view==='catalog'||view==='delivery'||view==='ai')&&<aside className="context-inspector">
          <div className="pane-title"><span>{view==='terms'?'字段详情':view==='delivery'?'导出说明':view==='ai'?'生成说明':'数据源详情'}</span><button aria-label="收起详情面板" title="收起详情面板" onClick={()=>setInspectorOpen(false)}><Icon name="close"/></button></div>
          <div className="inspector-scroll">
            {project ? (
              <>
                {view === "terms" && term && draft ? (
                  <>
                    <div className="property-group">
                      {visibleAttributeId?<div className="selected-field-editor"><h2>{draft.attributes.find(a=>a.id===visibleAttributeId)?.name||"未命名字段"}</h2><p className="source-label">{sourceColumn?`${sourceColumn.tableName}.${sourceColumn.name}`:'未映射字段'}</p>{draft.attributes.filter(a=>a.id===visibleAttributeId).map(a=><React.Fragment key={a.id}><label>业务名称<input aria-label="所选字段业务名称" value={a.name} maxLength={512} onChange={e=>editAttribute(a.id,{name:e.target.value})}/></label><label>业务释义<textarea aria-label="所选字段业务释义" rows={6} maxLength={20000} value={a.description} onChange={e=>editAttribute(a.id,{description:e.target.value})}/></label></React.Fragment>)}<button disabled={dirty||!!busy} title={dirty?'请先保存或撤销未保存修改，再预览真实模型输入':'真实本地或用户主动选择的在线模型，不使用预制建议'} onClick={()=>setAssistant({kind:'definition',termId:term.id,attributeId:visibleAttributeId})}><Icon name="sparkle"/>AI完善释义</button><p className="property-hint">{phraseWrap("仅使用该字段元数据。先预览、再推理，不读取业务行。")}</p></div>:<p className="property-hint">{phraseWrap(query.trim()?"当前筛选没有可显示的选中字段。清除筛选，或从列表中选择字段。":"选择字段，在此编辑详情。")}</p>}
                    </div>
                    <details className="property-group term-properties"><summary>术语信息</summary><label>术语名称<input aria-label="术语名称" maxLength={512} value={draft.name} onChange={e=>patch({name:e.target.value,reviewed:false})}/></label><label>术语定义<textarea rows={4} maxLength={20000} value={draft.description} onChange={e=>patch({description:e.target.value,reviewed:false})}/></label></details>
                    <details className="property-group"><summary>来源与物理映射</summary>
                      {term.represents.map((id) => (
                        <p key={id}>
                          <Icon name="table" />{" "}
                          {tables.find((t) => t.id === id)?.name ?? id}
                        </p>
                      ))}
                      {sourceColumn && (
                        <dl>
                          <dt>选中字段</dt>
                          <dd>
                            {sourceColumn.tableName}.{sourceColumn.name}
                          </dd>
                          <dt>类型</dt>
                          <dd>{sourceColumn.type}</dd>
                          <dt>可空（声明）</dt>
                          <dd>{sourceColumn.is_nullable ? "是" : "否"}</dd>
                        </dl>
                      )}
                    </details>
                  </>
                ) : view === "catalog" && table ? (
                  <div className="property-group">
                    <h2>来源表</h2>
                    <dl>
                      <dt>表名</dt>
                      <dd>{table.name}</dd>
                      <dt>类型</dt>
                      <dd>{table.type}</dd>
                      <dt>字段数</dt>
                      <dd>{table.columns.length}</dd>
                      <dt>主键列名</dt>
                      <dd>{table.pk.join(", ") || "未声明"}</dd>
                      <dt>注释</dt>
                      <dd>{table.description || "无"}</dd>
                    </dl>
                    <p className="property-hint">
                      来源元数据只读；本版不修改数据库、不执行 SQL。
                    </p>
                  </div>
                ) : view === "delivery" && project ? (
                  <div className="property-group">
                    <h2>导出与备份</h2>
                    <p className="property-hint">{phraseWrap(dirty ? "请先保存术语修改，再导出已保存的模型。" : "导出是已保存模型的副本；完整备份另含审核与变化记录。")}</p>
                    <dl>
                      <dt>待审核术语</dt>
                      <dd>{pending}</dd>
                      <dt>本体 YAML</dt>
                      <dd>不含本地审核记录，也不含样本值</dd>
                      <dt>完整备份</dt>
                      <dd>.owproject，导入为新项目，不覆盖原项目</dd>
                    </dl>
                    <button disabled={!project||dirty||!!busy} onClick={()=>void backupProject()}><Icon name="save"/>完整项目备份</button>
                  </div>
                ) : view === "ai" && project ? (
                  <div className="property-group">
                    <h2>模型生成说明</h2>
                    <p className="property-hint">{phraseWrap("默认使用随包本地模型。切换到在线模型后，必须先预览发送范围并明确勾选同意，应用才会向外发送结构元数据。")}</p>
                    <p className="property-hint">{phraseWrap("生成结果会保存为独立待审核项目，不会改写当前项目。轻量模型不能替代专业审查。")}</p>
                  </div>
                ) : (
                  <div className="property-group">
                    <h2>项目摘要</h2>
                    <dl>
                      <dt>表 / 视图</dt>
                      <dd>{tables.length}</dd>
                      <dt>术语</dt>
                      <dd>{terms.length}</dd>
                      <dt>待审核</dt>
                      <dd>{pending}</dd>
                    </dl>

                  </div>
                )}
                {project.warnings.length > 0 && (
                  <details className="property-group">
                    <summary>
                      历史来源与限制 <span>{project.warnings.length}</span>
                    </summary>
                    <p>以下记录生成/导入时的情况，不代表当前审核状态；以实时术语审核计数为准。</p>
                    {project.warnings.map((w, i) => (
                      <p className="property-hint" key={i}>
                        {w}
                      </p>
                    ))}
                  </details>
                )}
              </>
            ) : (
              <div className="property-group">
                <h2>未打开项目</h2>
                <p>从左侧项目树打开项目；从工具栏导入文件或打开合成演示。</p>
                <dl>
                  <dt>存储模式</dt>
                  <dd>
                    {mode === "desktop"
                      ? "Electron 桌面本机库"
                      : "浏览器独立验收库"}
                  </dd>
                </dl>
                <p className="property-hint">
                  桌面与浏览器项目库隔离是有意设计，不自动复制任何数据。空库不表示数据被删除。
                </p>
              </div>
            )}
            <details className="property-group">
              <summary>数据与隐私边界</summary>
              <p className="property-hint">
                基础流程无需密钥。模型仅在确认后请求服务。项目保存在本机；样本值导出时排除。
              </p>
              <button onClick={() => navigate("diagnostics")}>
                查看系统诊断
              </button>
            </details>
          </div>
        </aside>}
      </div>
      <footer className="desktop-statusbar">
        <span>
          <Icon
            name={
              busy
                ? "loading"
                : health?.status === "blocked"
                  ? "error"
                  : health
                    ? "shield"
                    : "loading"
            }
            spin={!!busy || !health}
          />
          {busy ||
            (health?.status === "blocked"
              ? "自检失败，写入受保护"
              : health
                ? "本地工作空间就绪"
                : "正在自检")}
        </span>
        <span>
          {project
            ? `已保存版本：${tables.length} 表 · ${terms.length} 术语 · ${pending} 待审`
            : "未打开项目"}
        </span>
        <span>
          <Icon name={dirty ? "circle-filled" : "check"} />
          {dirty ? "有未保存修改" : "已保存状态"}
        </span>
        <span className="status-spacer" />
        <span>{mode === "desktop" ? "桌面本机库" : "浏览器独立验收库"}</span>
        <span>未签名开发版</span>
      </footer>
      {about && (
        <AboutPanel
          version={health?.version ?? product.version}
          runtime={health ? `${health.platform} / ${health.arch}` : '正在检测'}
          onClose={() => setAbout(false)}
        />
      )}
      {activityOpen && (
        <div className="modal-backdrop" onClick={() => setActivityOpen(false)}>
          <section className="modal activity-log" role="dialog" aria-modal="true" aria-labelledby="activity-title" onClick={(e)=>e.stopPropagation()}>
            <header>
              <h2 id="activity-title">最近操作与故障</h2>
              <button onClick={() => setActivityOpen(false)} aria-label="关闭对话框"><Icon name="close"/></button>
            </header>
            <p className="property-hint">{phraseWrap("这里记录本机最近的失败原因与处理建议，不含密钥、文件内容和模型输出。")}</p>
            {activity.length === 0 ? <p>还没有记录。</p> : (
              <ol className="activity-list">
                {activity.map((entry, i) => (
                  <li key={entry.at + i} className={entry.level === "error" ? "error" : ""}>
                    <time dateTime={entry.at}>{formatDate(entry.at)}</time>
                    <strong>[{entry.code}]</strong>
                    <p>{entry.message}</p>
                    {entry.hint && <p className="property-hint">{entry.hint}</p>}
                  </li>
                ))}
              </ol>
            )}
            <footer>
              <button onClick={() => setActivityOpen(false)}>关闭</button>
            </footer>
          </section>
        </div>
      )}
      {recovery && project && (
        <div className="modal-backdrop">
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="recovery-title">
            <header>
              <h2 id="recovery-title">发现未保存的编辑</h2>
            </header>
            <p>
              {phraseWrap(`项目“${project.name}”在上次关闭或中断前，术语编辑尚未保存。`)}
              草稿时间：{formatDate(recovery.updatedAt)}。
            </p>
            {recovery.stale ? (
              <p className="warning-text">{phraseWrap("项目在此之后已另有保存，无法自动合并这份草稿。可丢弃草稿，或先记下内容再手工核对。")}</p>
            ) : (
              <p>{phraseWrap("恢复后仍需你核对并保存，才会写入项目文件。")}</p>
            )}
            <footer>
              <button onClick={() => void discardDraft()}>丢弃草稿</button>
              <button className="primary" disabled={recovery.stale} onClick={() => void restoreDraft()}>恢复编辑</button>
            </footer>
          </section>
        </div>
      )}
      {modal && (
        <div className="modal-backdrop">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
          >
            <header>
              <h2 id="modal-title">
                {modal.kind === "create" ? "新建本地项目" : "导入为独立项目"}
              </h2>
              <button
                disabled={!!busy}
                onClick={() => setModal(null)}
                aria-label="关闭对话框"
              >
                <Icon name="close" />
              </button>
            </header>
            <label>
              项目名称
              <input
                autoFocus
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            {modal.kind === "import" ? (
              <>
                <p>
                  文件：{modal.file.name}。SQLite
                  仅提取元数据，不读取业务行；原生模型可含定义及样本，样本仅在本机保留且导出时排除。不执行导入
                  SQL。
                </p>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={localConsent}
                    onChange={(e) => setLocalConsent(e.target.checked)}
                  />
                  同意在本机读取并新建项目，不覆盖旧项目
                </label>
              </>
            ) : (
              <p>空白项目不自动生成内容。导入结构将建立另一个独立项目。</p>
            )}
            <footer>
              <button disabled={!!busy} onClick={() => setModal(null)}>
                取消
              </button>
              <button
                className="primary"
                disabled={
                  !!busy ||
                  !name.trim() ||
                  (modal.kind === "import" && !localConsent)
                }
                onClick={() => void create()}
              >
                {busy || "创建并打开"}
              </button>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}
