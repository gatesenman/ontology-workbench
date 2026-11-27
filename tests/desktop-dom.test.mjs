// @vitest-environment jsdom
// DOM behavior only; jsdom does NOT validate pixel layout or replace real GUI acceptance.
import { it, expect } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import { Blob as NodeBlob, File as NodeFile } from "node:buffer";
import { URL as NodeURL } from "node:url";
// Main-process modules keep Node URL semantics even though the renderer is simulated.
globalThis.URL = NodeURL;
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
async function until(predicate) {
  for (let i = 0; i < 150; i++) {
    if (predicate()) return;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
  }
  throw new Error("DOM condition timed out");
}
it("real desktop controls create/edit/persist a synthetic project and show key-free offline preview", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "ontology-dom-"));
  const child = spawn(
    process.execPath,
    [path.resolve("scripts/dom-test-backend.mjs"), directory],
    { stdio: ["pipe", "pipe", "pipe"] },
  );
  const pending = new Map();
  let sequence = 0;
  let ready;
  const initialized = new Promise((resolve) => {
    ready = resolve;
  });
  const reader = createInterface({ input: child.stdout });
  reader.on("line", (line) => {
    const message = JSON.parse(line);
    if (message.ready) ready();
    else {
      pending.get(message.id)?.(message.result);
      pending.delete(message.id);
    }
  });
  await initialized;
  const service = {
    execute: (command) =>
      new Promise((resolve) => {
        const id = ++sequence;
        pending.set(id, resolve);
        child.stdin.write(JSON.stringify({ id, command }) + "\n");
      }),
  };
  const runtime = {
    service,
    store: {
      list: async () => {
        const r = await service.execute({ kind: "list" });
        return r.value;
      },
      open: async (id) => {
        const r = await service.execute({ kind: "open", id });
        return r.value.project;
      },
    },
    shutdown: async () => {
      reader.close();
      const stopped = new Promise((resolve) => child.once("exit", resolve));
      child.kill("SIGTERM");
      await stopped;
    },
  };
  let desktopAction;
  window.ontology = {
    onDesktopAction: (listener) => { desktopAction = listener; return () => { desktopAction = undefined; }; },
    mode: "desktop",
    execute: (c) => runtime.service.execute(c),
  };
  const { Workbench } = await import("../src/renderer/Workbench.tsx");
  const target = document.createElement("div");
  document.body.append(target);
  let root = createRoot(target);
  try {
    await act(async () => {
      root.render(React.createElement(Workbench));
    });
    expect(document.querySelector(".native-desktop")).not.toBeNull();
    expect(typeof desktopAction).toBe("function");
    await until(() => document.querySelector(".starter-strip, .first-run-empty"));
    expect(document.body.textContent).toMatch(/欢迎使用语义工作台|本机还没有项目/);
    const menuLabels = [...document.querySelectorAll(".desktop-menu button")].map((b) => b.textContent);
    expect(menuLabels.some((t) => t.includes("完整项目备份"))).toBe(true);
    expect(menuLabels.some((t) => t.includes("最近操作与故障"))).toBe(true);
    await act(async () => desktopAction("new"));
    expect(document.querySelector('[role="dialog"]').textContent).toContain("新建本地项目");
    await act(async () => [...document.querySelectorAll('[role="dialog"] button')].find(b => b.textContent === "取消").click());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => desktopAction("untrusted-command"));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(document.querySelector(".project-explorer")).not.toBeNull();
    expect(document.querySelector(".context-inspector")).toBeNull();
    expect(document.querySelectorAll(".desktop-menubar > .desktop-menu")).toHaveLength(4);
    expect(document.querySelectorAll(".task-navigation > button")).toHaveLength(4);
    expect(document.querySelectorAll(".codicon").length).toBeGreaterThan(15);
    const help = Array.from(
      document.querySelectorAll(".desktop-menu button"),
    ).find((b) => b.textContent.includes("使用指南与关于"));
    await act(async () => help.click());
    expect(document.querySelector('[role="dialog"]').textContent).toContain(
      "5分钟",
    );
    const aboutTab = Array.from(
      document.querySelectorAll(".about-tabs button"),
    ).find((b) => b.textContent.includes("关于软件"));
    await act(async () => aboutTab.click());
    expect(document.querySelector(".product-about").textContent).toContain(
      "非 NVIDIA 官方产品",
    );
    expect(document.querySelector(".product-about").textContent).toContain(
      JSON.parse(await fs.readFile("package.json", "utf8")).version,
    );
    const licenseTab = Array.from(
      document.querySelectorAll(".about-tabs button"),
    ).find((b) => b.textContent.includes("第三方许可"));
    await act(async () => licenseTab.click());
    expect(document.querySelector(".license-text").textContent).toContain(
      "Apache License",
    );
    await act(async () =>
      document.querySelector('[aria-label="关闭使用指南"]').click(),
    );
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    const demo = Array.from(
      document.querySelectorAll(".desktop-toolbar button"),
    ).find((b) => b.textContent.includes("合成演示"));
    await act(async () => {
      demo.click();
    });
    await until(() => document.querySelector(".editable-grid"));
    expect(document.querySelectorAll(".editable-grid tbody tr")).toHaveLength(
      2,
    );
    expect(document.querySelector(".review-bar")).toBeNull();
    expect(document.querySelector(".review-commands")).not.toBeNull();
    expect(document.querySelector(".project-full-name")?.textContent.trim().length).toBeGreaterThan(0);
    expect(document.querySelector(".explorer-footer").textContent).not.toContain("模型与生成");
    expect(document.querySelector(".modeling-subnav").textContent).toContain("模型生成");
    // Production assistance uses the real backend. This unconfigured runtime must preview only.
    const byText=(label)=>Array.from(document.querySelectorAll("button")).find(b=>b.textContent.includes(label));
    await act(async()=>byText("规则审查").click());
    await until(()=>document.querySelector(".rule-findings"));
    expect(document.querySelector(".assistant-panel").textContent).toContain("确定性规则");
    await act(async()=>byText("定位字段").click());
    expect(document.querySelector(".assistant-panel")).toBeNull();
    await act(async()=>byText("AI完善释义").click());
    await until(()=>document.querySelector(".assistant-panel pre"));
    expect(document.querySelector(".assistant-panel").textContent).toContain("完整请求预览");
    expect(document.querySelector(".assistant-panel pre").textContent).toContain("current_definition");
    expect(byText("生成释义建议").disabled).toBe(true);
    await act(async()=>document.querySelector('[aria-label="关闭辅助窗口"]').click());
    expect(document.querySelector(".assistant-panel")).toBeNull();
    expect(document.querySelectorAll('.editable-grid input,.editable-grid textarea')).toHaveLength(0);
    expect(document.querySelectorAll('.selected-field-editor')).toHaveLength(1);
    const selectedName=document.querySelector('.selected-field-editor h2').textContent;
    expect(selectedName.length).toBeGreaterThan(0);
    const filter=document.querySelector('[aria-label="筛选字段属性"]');
    await act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(filter,'NO_SUCH_SYNTHETIC_FIELD');filter.dispatchEvent(new Event('input',{bubbles:true}));});
    expect(document.querySelector('.filter-empty').textContent).toContain('没有匹配的字段');
    expect(document.querySelector('.selected-field-editor')).toBeNull();
    expect(document.querySelector('.context-inspector').textContent).toContain('当前筛选没有可显示的选中字段');
    expect(document.querySelector('[aria-label="所选字段业务名称"]')).toBeNull();
    await act(async()=>byText('清除筛选').click());expect(document.querySelectorAll('.editable-grid tbody tr')).toHaveLength(2);
    expect(document.querySelector('.selected-field-editor h2').textContent).toBe(selectedName);
    document.querySelector('.term-properties').open=true;
    const name = document.querySelector(
      '[aria-label="术语名称"]',
    );
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      ).set.call(name, "DOM 人工校正术语");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(document.querySelector('.review-tag').textContent).toContain('更改待审核');
    expect(document.querySelector('.desktop-statusbar').textContent).toContain('已保存版本');
    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "s",
          ctrlKey: true,
          bubbles: true,
        }),
      );
    });
    await until(() =>
      document
        .querySelector(".inline-notice")
        ?.textContent.includes("已保存到本机"),
    );
    const projects = await runtime.store.list();
    const stored = await runtime.store.open(projects.projects[0].id);
    expect(stored.model.semantic_layer.terms[0].name).toBe("DOM 人工校正术语");
    const ai = Array.from(
      document.querySelectorAll(".modeling-subnav button"),
    ).find((b) => b.textContent.includes("模型生成"));
    await act(async () => ai.click());
    await until(() => document.querySelector(".ai-table-list"));
    expect(document.querySelector(".context-inspector").textContent).toContain("模型生成说明");
    await act(async () =>
      document.querySelector(".ai-table-list input").click(),
    );
    const preview = Array.from(document.querySelectorAll("button")).find((b) =>
      b.textContent.includes("预览发送内容"),
    );
    expect(preview.disabled).toBe(false);
    await act(async () => preview.click());
    await until(() => document.querySelector(".ai-consent"));
    expect(document.querySelector(".ai-consent").textContent).toContain(
      "仅本机离线预览",
    );
    const body = JSON.parse(
      document.querySelector(".ai-consent pre").textContent,
    );
    expect(body).not.toHaveProperty("model");
    const generate = Array.from(document.querySelectorAll("button")).find((b) =>
      b.textContent.includes("同意并生成独立草稿"),
    );
    expect(generate.disabled).toBe(true);
    expect(
      (await runtime.service.execute({ kind: "ai.jobs" })).value.jobs,
    ).toHaveLength(0);
    // Real mapping commands via the same owned backend process, no UI response fixture.
    let reviewed=await runtime.store.open(stored.id);
    for(const t of reviewed.model.semantic_layer.terms){const r=await service.execute({kind:"edit",id:reviewed.id,revision:reviewed.revision,termId:t.id,name:t.name,description:t.description,attributes:t.columns_attributes.map(({id,name,description})=>({id,name,description})),reviewed:true});expect(r.ok).toBe(true);reviewed=r.value.project;}
    const {MappingWorkspace}=await import("../src/renderer/MappingWorkspace.tsx");
    function MappingHarness(){const [p,setP]=React.useState(reviewed),[mode,setMode]=React.useState("objects");return React.createElement(React.Fragment,null,React.createElement("button",{id:"test-relations",onClick:()=>setMode("relations")},"关系工作区"),React.createElement(MappingWorkspace,{project:p,mode,onChange:setP}));}
    await act(async()=>root.render(React.createElement(MappingHarness)));
    const button=(text)=>Array.from(document.querySelectorAll("button")).find(b=>b.textContent===text||b.textContent.endsWith(text));
    await act(async()=>button("扫描已审核术语").click());
    await until(()=>document.querySelectorAll(".mapping-link").length===2);
    const filterSelect=document.querySelector('[aria-label="候选状态筛选"]');await act(async()=>{filterSelect.value="accepted";filterSelect.dispatchEvent(new Event("change",{bubbles:true}));});expect(document.querySelector(".mapping-list").textContent).toContain("当前筛选没有候选");await act(async()=>button("显示全部候选").click());
    for(let i=0;i<2;i++){
      const row=Array.from(document.querySelectorAll(".mapping-list tbody tr")).find(r=>r.textContent.includes("待审核"));
      await act(async()=>row.querySelector("button").click());
      expect(button("接受").disabled).toBe(true);
      await act(async()=>document.querySelector(".mapping-confirm input").click());
      expect(button("接受").disabled).toBe(false);
      await act(async()=>button("接受").click());
      await until(()=>document.querySelector(".mapping-evidence").textContent.includes("已接受"));
    }
    await act(async()=>document.querySelector("#test-relations").click());
    await until(()=>document.querySelectorAll(".mapping-link").length===1);
    await act(async()=>document.querySelector(".mapping-link").click());
    expect(document.querySelector(".mapping-evidence").textContent).toContain("不代表数据完整性已通过");
    expect(document.querySelector(".mapping-column-labels").textContent).toContain("main.orders.customer_id");
    expect(document.querySelector(".mapping-column-labels").textContent).toContain("main.customers.id");
    expect(document.querySelector(".mapping-column-labels").textContent).not.toContain("demo_col_");
    expect(document.querySelector(".mapping-id-diagnostics").textContent).toContain("demo_col_orders_customer_id");
    await act(async()=>document.querySelector(".mapping-confirm input").click());
    await act(async()=>button("接受").click());
    await until(()=>button("查询计划预览"));
    await act(async()=>button("查询计划预览").click());
    await until(()=>document.querySelector(".mapping-query"));
    expect(document.querySelector(".mapping-query").textContent).toContain("仅预览 · 未执行");
    expect(document.querySelector(".mapping-query").textContent).toContain("JOIN");
    const mapped=await runtime.store.open(reviewed.id);
    expect(mapped.model.semantic_layer.concepts).toHaveLength(2);
    expect(mapped.model.semantic_layer.semantic_fks).toHaveLength(1);
    // Actual delivery controls and backend restore; DOM file save is captured, not a GUI claim.
    const originalBlob=globalThis.Blob, createUrl=URL.createObjectURL, anchorClick=HTMLAnchorElement.prototype.click;
    const downloads=[];globalThis.Blob=NodeBlob;
    URL.createObjectURL=(blob)=>{downloads.push(blob);return createUrl(blob);};
    HTMLAnchorElement.prototype.click=function(){};
    try {
      window.history.replaceState(null,"","/");
      await act(async()=>root.render(React.createElement(Workbench)));
      await until(()=>document.querySelector(".cell-link"));
      await act(async()=>document.querySelector(".cell-link").click());
      await until(()=>document.querySelector(".task-navigation"));
      const deliveryTab=()=>Array.from(document.querySelectorAll(".task-navigation button")).find(b=>b.textContent.includes("导出交付"));
      await act(async()=>deliveryTab().click());
      await until(()=>document.querySelector(".delivery-workspace"));
      expect(document.querySelector('progress[aria-label="术语审核完成度"]').value).toBe(2);
      expect(document.querySelector(".delivery-checks").textContent).toContain("已审核 2 / 2");
      await act(async()=>button("完整项目备份").click());
      await until(()=>downloads.length===1);
      const backupText=await downloads[0].text();expect(backupText).toContain("reviewedTermIds");
      await act(async()=>button("导出本体 YAML").click());
      await until(()=>downloads.length===2);expect(await downloads[1].text()).toContain("semantic_fks");
      window.history.replaceState(null,"",`/#project=${mapped.id}&view=delivery`);
      await act(async()=>button("导入 / 恢复备份").click());
      const input=document.querySelector('input[type="file"]');
      Object.defineProperty(input,"files",{configurable:true,value:[new NodeFile([backupText],"dom-complete.owproject",{type:"application/json"})]});
      await act(async()=>input.dispatchEvent(new Event("change",{bubbles:true})));
      await until(()=>document.querySelector(".modal"));expect(document.querySelector(".modal").textContent).toContain("不覆盖旧项目");
      await act(async()=>document.querySelector('.modal input[type="checkbox"]').click());
      await act(async()=>document.querySelector(".modal .primary").click());
      await until(()=>!document.querySelector(".modal"));
      const list=await runtime.store.list();expect(list.projects).toHaveLength(2);
      const restored=await runtime.store.open(list.projects.find(p=>p.name==="dom-complete").id);
      expect(restored.id).not.toBe(mapped.id);expect(restored.model).toEqual(mapped.model);
      expect(new URLSearchParams(window.location.hash.slice(1)).get("project")).toBe(restored.id);
      expect(restored.reviewedTermIds).toEqual(mapped.reviewedTermIds);expect(restored.mapping).toEqual(mapped.mapping);
      await act(async()=>deliveryTab().click());expect(document.querySelector(".delivery-checks").textContent).toContain("已审核 2 / 2");
      expect(new URLSearchParams(window.location.hash.slice(1)).get("view")).toBe("delivery");
      // Remount uses the current address, like reload, with the same actual backend store.
      await act(async()=>root.unmount()); root=createRoot(target);
      await act(async()=>root.render(React.createElement(Workbench)));
      await until(()=>document.querySelector(".delivery-workspace"));
      expect(new URLSearchParams(window.location.hash.slice(1)).get("project")).toBe(restored.id);
      expect(document.querySelector(".desktop-app").textContent).toContain("dom-complete");
      const afterReload=await runtime.store.open(mapped.id);
      expect(afterReload).toEqual(mapped);
      window.history.pushState(null,"",`/#project=${mapped.id}&view=terms`);
      await act(async()=>window.dispatchEvent(new HashChangeEvent("hashchange")));
      await until(()=>document.querySelector(".editable-grid") && document.querySelector(".project-full-name")?.textContent !== "dom-complete");
      expect(new URLSearchParams(window.location.hash.slice(1)).get("project")).toBe(mapped.id);
      expect(new URLSearchParams(window.location.hash.slice(1)).get("view")).toBe("terms");
      expect(document.querySelector(".delivery-workspace")).toBeNull();
      window.history.pushState(null,"",`/#project=${mapped.id}&view=delivery`);
      await act(async()=>window.dispatchEvent(new HashChangeEvent("hashchange")));
      await until(()=>document.querySelector(".delivery-workspace"));
      expect(new URLSearchParams(window.location.hash.slice(1)).get("view")).toBe("delivery");
      // Closing clears the project link; remount cannot reopen a stale project.
      await act(async()=>button("关闭当前项目").click());
      expect(new URLSearchParams(window.location.hash.slice(1)).get("project")).toBeNull();
      await act(async()=>root.unmount()); root=createRoot(target);
      await act(async()=>root.render(React.createElement(Workbench)));
      await until(()=>document.querySelectorAll(".cell-link").length===2);
      expect(document.querySelector(".delivery-workspace")).toBeNull();
      // Invalid links report this store's absence, never silently imply data loss.
      window.history.replaceState(null,"","/#project=9ce093da-d25d-4eb1-8c43-5273cf4a7764&view=delivery");
      await act(async()=>root.unmount()); root=createRoot(target);
      await act(async()=>root.render(React.createElement(Workbench)));
      await until(()=>document.querySelector(".inline-notice")?.textContent.includes("不在当前项目库"));
      expect((await runtime.store.list()).projects).toHaveLength(2);
      window.history.replaceState(null,"","/");
    } finally {globalThis.Blob=originalBlob;URL.createObjectURL=createUrl;HTMLAnchorElement.prototype.click=anchorClick;}
  } finally {
    await act(async () => root.unmount());
    target.remove();
    delete window.ontology;
    await runtime.shutdown();
    await fs.rm(directory, { recursive: true, force: true });
  }
}, 15000);
