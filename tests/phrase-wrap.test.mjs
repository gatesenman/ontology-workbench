// @vitest-environment jsdom
import { it, expect } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { promises as fs } from "node:fs";
import { phraseWrap } from "../src/renderer/phrase-wrap.tsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function renderWrap(text) {
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  act(() => {
    root.render(React.createElement("p", null, phraseWrap(text)));
  });
  const p = el.querySelector("p");
  const html = p.innerHTML;
  const textContent = el.textContent;
  const spans = [...p.querySelectorAll("span.phrase-nowrap")].map((s) => s.textContent);
  act(() => {
    root.unmount();
  });
  el.remove();
  return { html, textContent, spans };
}

it("wraps punctuated phrases in nowrap spans and never inserts wbr", () => {
  const { html, textContent, spans } = renderWrap(
    "客户与订单 · 真实本地AI验收（合成数据）",
  );
  expect(textContent).toBe("客户与订单 · 真实本地AI验收（合成数据）");
  expect(html).not.toMatch(/<wbr/i);
  expect(spans.length).toBeGreaterThan(1);
  expect(spans.some((s) => s.includes("真实本地AI验收") && !s.includes("（"))).toBe(true);
  expect(spans.some((s) => s.startsWith("（") && s.includes("合成数据）"))).toBe(true);
  expect(html).toMatch(/class="phrase-nowrap"/);
});

it("keeps relation sides intact and only allows a wrap at the arrow", () => {
  const { html, textContent, spans } = renderWrap("main.orders → main.customer");
  expect(textContent).toBe("main.orders → main.customer");
  expect(html).not.toMatch(/<wbr/i);
  expect(spans.some((s) => s.includes("main.orders"))).toBe(true);
  expect(spans.some((s) => s.includes("main.customer"))).toBe(true);
});

it("puts required words wholly inside one nowrap phrase, with no mid-word wbr or zwsp", () => {
  const sample = "仅使用该字段元数据。先预览、再推理，不读取业务行。";
  const { html, textContent, spans } = renderWrap(sample);
  expect(textContent).toBe(sample);
  expect(html).not.toMatch(/<wbr/i);
  expect(html).not.toMatch(/\u200b|\u200d/);
  for (const word of ["读取", "业务行", "使用", "验收", "标识键", "对象"]) {
    const { spans: wordSpans, html: wordHtml } = renderWrap(`请先接受业务对象及标识键，再处理${word}。`);
    expect(wordSpans.some((s) => s.includes(word))).toBe(true);
    expect(wordHtml).not.toMatch(/<wbr/i);
  }
  expect(spans.some((s) => s.includes("不读取业务行"))).toBe(true);
});

it("requires phrase-nowrap nowrap in CSS instead of treating keep-all as a CJK guarantee", async () => {
  const css = await fs.readFile("src/renderer/task-layout.css", "utf8");
  expect(css).toMatch(/\.phrase-nowrap\s*\{[^}]*white-space:\s*nowrap/s);
  expect(css).not.toMatch(/\.phrase-nowrap[^}]*<wbr/);
});
