import { describe, it, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { columnLabels, columnLabel } from "../src/renderer/column-labels.ts";
import { projectWorkflow } from "../src/renderer/project-workflow.ts";
import { DeliveryWorkspace } from "../src/renderer/DeliveryWorkspace.tsx";
import { demoModel } from "../dist-node-v10/core/demo.js";
import { projectSchema } from "../dist-node-v10/core/model.js";
import { emptyMapping } from "../dist-node-v10/core/mapping/state.js";
function project() { return projectSchema.parse({ id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name:"AI待审核-保留用户名称", revision:1, createdAt:"2026-11-22T08:00:00.000Z", updatedAt:"2026-11-22T08:00:00.000Z", source:"demo", sourceName:"合成",model:demoModel(),reviewedTermIds:[],warnings:[] }); }
describe("business-facing names and truthful workflow",()=>{
 it("resolves opaque IDs only from metadata and keeps schema isolation",()=>{ const m=demoModel();const other=structuredClone(m.data_layer.databases[0].schemas[0]);other.name="archive";other.id="other_schema";for(const t of other.tables) {t.id+="_other";for(const c of t.columns)c.id+="_other";}m.data_layer.databases[0].schemas.push(other);const labels=columnLabels(m);expect(columnLabel(labels,"demo_col_orders_customer_id")).toBe("main.orders.customer_id");expect(columnLabel(labels,"demo_col_orders_customer_id_other")).toBe("archive.orders.customer_id");});
 it("does not invent names by parsing unknown IDs",()=>{const text=columnLabel(columnLabels(demoModel()),"main.customers.suspected_id");expect(text).toContain("未解析列");expect(text).not.toContain("suspected_id");});
 it("marks blank metadata names explicitly",()=>{const m=demoModel();m.data_layer.databases[0].schemas[0].tables[0].columns[0].name=" ";expect(columnLabel(columnLabels(m),"demo_col_customers_id")).toBe("main.customers.〈未命名列〉");});
 it("routes unreviewed and unscanned projects to real outstanding work",()=>{const p=project();expect(projectWorkflow(p).next.view).toBe("terms");p.reviewedTermIds=p.model.semantic_layer.terms.map(t=>t.id);expect(projectWorkflow(p).next.view).toBe("advanced");p.mapping.job={status:"completed",id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",message:"已扫描"};expect(projectWorkflow(p).next.view).toBe("delivery");expect(p.name).toBe("AI待审核-保留用户名称");});
 it("legacy projects default without renaming or fabricated review",()=>{const p=project();const raw=JSON.parse(JSON.stringify(p));delete raw.mapping;expect(projectSchema.parse(raw).mapping).toEqual(emptyMapping());expect(projectWorkflow(projectSchema.parse(raw)).reviewed).toBe(0);});
 it("delivery distinguishes exchange, recovery and release limitations",()=>{const html=renderToStaticMarkup(React.createElement(DeliveryWorkspace,{project:project(),busy:false,onExport(){},onBackup(){},onImport(){}}));for(const text of ["完整项目备份","重新待审","不覆盖原项目","Windows","尚未扫描"])expect(html).toContain(text);});
});
