import { it, expect } from "vitest";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { startPreview } from "../dist-node-v10/preview/server.js";
import { ProjectStore } from "../dist-node-v10/core/store.js";
import { demoModel } from "../dist-node-v10/core/demo.js";

const VERSION = JSON.parse(await fs.readFile("package.json", "utf8")).version;
const NAME = "客户与订单 · 真实本地AI验收（合成数据）";
const CHROME = process.env.CHROME || "google-chrome-stable";

function extractRule(css, selector) {
  const start = css.indexOf(selector + "{");
  if (start < 0) return "";
  const end = css.indexOf("}", start);
  return css.slice(start, end + 1);
}

it("keeps column floors and phrase-nowrap rules in CSS, not keep-all as a CJK wrap proof", async () => {
  const css = await fs.readFile("src/renderer/task-layout.css", "utf8");
  expect(css).toContain("--rail-min: 196px");
  expect(css).toContain("--main-min: 280px");
  expect(css).toContain("minmax(var(--rail-min),var(--rail-width))");
  expect(css).toContain("minmax(var(--main-min),1fr)");
  expect(css).toMatch(/@media \(max-height:740px\)/);
  expect(css).toMatch(/@media \(max-width:1180px\)/);
  expect(css).toContain("delivery-fill");
  expect(css).toContain("padding-bottom:max(56px,4.5rem)");
  expect(css).toContain("--inspector-overlay-top");
  expect(css).toContain("dev-caption-short");
  expect(css).not.toContain(".refined-workbench .dev-caption { display:none; }");
  expect(css).toMatch(/\.phrase-nowrap\s*\{[^}]*white-space:\s*nowrap/s);
  expect(css).toMatch(/\.delivery-metric\s*\{[^}]*white-space:\s*nowrap/s);
});

async function launchChrome(userData) {
  const child = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--disable-features=Translate,TranslateUI",
      "--lang=zh-CN",
      "--remote-debugging-port=0",
      `--user-data-dir=${userData}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("chrome debug port timeout")), 20000);
    const onLine = (line) => {
      const match = String(line).match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve(Number(match[1]));
      }
    };
    createInterface({ input: child.stderr }).on("line", onLine);
    createInterface({ input: child.stdout }).on("line", onLine);
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error("chrome exited early " + code));
    });
  });
  return { child, port };
}

async function openPage(debugPort) {
  const page = await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, {
    method: "PUT",
  }).then((r) => r.json());
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  let seq = 0;
  const pending = new Map();
  const waiters = new Map();
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id != null) {
      const job = pending.get(message.id);
      if (!job) return;
      pending.delete(message.id);
      message.error ? job.reject(new Error(message.error.message)) : job.resolve(message.result);
    } else if (message.method && waiters.has(message.method)) {
      const list = waiters.get(message.method);
      waiters.delete(message.method);
      for (const resolve of list) resolve(message.params);
    }
  });
  const send = (method, params) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const once = (method) =>
    new Promise((resolve) => {
      const list = waiters.get(method) ?? [];
      list.push(resolve);
      waiters.set(method, list);
    });
  await send("Page.enable");
  await send("Runtime.enable");
  return {
    send,
    once,
    close() {
      ws.close();
    },
  };
}

async function evaluate(page, expression) {
  const result = await page.send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw new Error(
      result.exceptionDetails.text ||
        result.exceptionDetails.exception?.description ||
        "evaluate failed",
    );
  }
  return result.result.value;
}

const MEASURE = `(() => {
  const box = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { top:r.top, bottom:r.bottom, left:r.left, right:r.right, width:r.width, height:r.height };
  };
  const overlap = (a, b) => !!(a && b && a.bottom > b.top + 1 && a.top < b.bottom - 1 && a.right > b.left + 1 && a.left < b.right - 1);
  const context = document.querySelector('.navigation-context');
  const last = context && (context.querySelector('button') || [...context.querySelectorAll('p')].at(-1));
  const commands = document.querySelector('.review-commands');
  const check = commands && commands.querySelector('.check-row');
  const save = commands && [...commands.querySelectorAll('button')].find((b) => b.textContent.includes('保存修改'));
  const name = document.querySelector('.project-full-name');
  const nameCss = name && getComputedStyle(name);
  const contextCss = context && getComputedStyle(context);
  const main = document.querySelector('.explorer-main');
  const delivery = document.querySelector('.delivery-actions');
  const scroller = document.querySelector('.document-content');
  if (scroller && delivery) scroller.scrollTop = scroller.scrollHeight;
  return {
    title: document.title,
    ready: !!document.querySelector('.refined-workbench'),
    classes: document.querySelector('.desktop-app')?.className ?? '',
    doc: { scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth, clientHeight: document.documentElement.clientHeight },
    lastText: last?.textContent.trim() ?? '',
    last: box(last),
    footer: box(document.querySelector('.explorer-footer')),
    explorer: main && { ...box(main), scrollHeight: main.scrollHeight, clientHeight: main.clientHeight, scrollTop: main.scrollTop },
    wrap: nameCss && { wordBreak: nameCss.wordBreak, overflowWrap: nameCss.overflowWrap, lineBreak: nameCss.lineBreak, text: name.textContent },
    contextWrap: contextCss && { wordBreak: contextCss.wordBreak, overflowWrap: contextCss.overflowWrap, lineBreak: contextCss.lineBreak },
    rail: box(document.querySelector('.project-explorer')),
    inspector: box(document.querySelector('.context-inspector')),
    pane: box(document.querySelector('.modeling-pane')),
    check: box(check),
    save: box(save),
    commandOverlap: overlap(box(check), box(save)),
    commandRow: !!(check && save && Math.abs(check.getBoundingClientRect().top - save.getBoundingClientRect().top) < 24),
    delivery: box(delivery),
    status: box(document.querySelector('.desktop-statusbar')),
    deliveryOverlap: overlap(box(delivery), box(document.querySelector('.desktop-statusbar'))),
    appearance: box(document.querySelector('.appearance-menu')),
    inspectorCommandOverlap: overlap(box(document.querySelector('.context-inspector')), box(save)) || overlap(box(document.querySelector('.context-inspector')), box(document.querySelector('.appearance-menu'))) || overlap(box(document.querySelector('.context-inspector')), box(check)),
    caption: box(document.querySelector('.dev-caption')),
    captionText: document.querySelector('.dev-caption')?.textContent.trim() ?? '',
    captionVisible: (() => {
      const prefer = ['.dev-caption-short', '.dev-caption-full', '.dev-caption'];
      const vw = document.documentElement.clientWidth;
      const vh = document.documentElement.clientHeight;
      for (const sel of prefer) {
        const el = document.querySelector(sel);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || r.width <= 1 || r.height <= 1) continue;
        let clipped = false;
        let p = el;
        while (p && p !== document.documentElement) {
          const s = getComputedStyle(p);
          const b = p.getBoundingClientRect();
          const hides = s.overflowX !== 'visible' || s.overflow !== 'visible';
          if (hides && p !== el && (r.right > b.right + 1 || r.left < b.left - 1)) clipped = true;
          p = p.parentElement;
        }
        return !clipped && r.left >= -1 && r.right <= vw + 1 && r.top >= -1 && r.bottom <= vh + 1;
      }
      return false;
    })(),
    captionClip: (() => {
      const prefer = ['.dev-caption-short', '.dev-caption-full'];
      for (const sel of prefer) {
        const el = document.querySelector(sel);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || r.width <= 1 || r.height <= 1) continue;
        return { sel, left:r.left, right:r.right, width:r.width, height:r.height, text: el.textContent.trim() };
      }
      return null;
    })(),
    hintCss: document.querySelector('.property-hint') && ((cs) => ({ wordBreak: cs.wordBreak, overflowWrap: cs.overflowWrap, lineBreak: cs.lineBreak }))(getComputedStyle(document.querySelector('.property-hint'))),
    evidenceCss: document.querySelector('.mapping-evidence p') && ((cs) => ({ wordBreak: cs.wordBreak, overflowWrap: cs.overflowWrap, lineBreak: cs.lineBreak }))(getComputedStyle(document.querySelector('.mapping-evidence p'))),
    deliveryCss: document.querySelector('.delivery-workspace td') && ((cs) => ({ wordBreak: cs.wordBreak, overflowWrap: cs.overflowWrap, lineBreak: cs.lineBreak }))(getComputedStyle(document.querySelector('.delivery-workspace td'))),
  };
})()`;

const PHRASE_LINES = `function phraseLines(words, selector) {
  const root = document.querySelector(selector);
  const result = {};
  if (!root) return { missing: true };
  const collect = (word) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node, target = null, offset = -1, visible = [];
    while ((node = walker.nextNode())) {
      const i = node.data.indexOf(word);
      if (i < 0) continue;
      const parent = node.parentElement;
      if (!parent || parent.closest('option, script, style, .visually-hidden')) continue;
      const range = document.createRange();
      range.setStart(node, i);
      range.setEnd(node, i + word.length);
      visible = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
      if (!visible.length) continue;
      target = node; offset = i; break;
    }
    if (!target) return { found: false, text: root.textContent };
    const tops = [...new Set(visible.map((r) => Math.round(r.top)))];
    return { found: true, lines: tops.length };
  };
  for (const word of words) result[word] = collect(word);
  return result;
}`;


async function ensureInspectorAndField(page) {
  await evaluate(page, `(() => {
    if (!document.querySelector('.context-inspector')) {
      const menu = document.querySelector('.appearance-menu');
      if (menu) menu.open = true;
      const button = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('显示详情'));
      button?.click();
      if (menu) menu.open = false;
    }
    document.querySelector('.field-select')?.click();
  })()`);
  const started = Date.now();
  while (Date.now() - started < 4000) {
    const ok = await evaluate(page, `!!document.querySelector('.selected-field-editor .property-hint')`);
    if (ok) return;
    await evaluate(page, `new Promise((r) => setTimeout(r, 80))`);
  }
}

async function phrases(page, words, selector) {
  return evaluate(page, `${PHRASE_LINES}; phraseLines(${JSON.stringify(words)}, ${JSON.stringify(selector)})`);
}

const MIDWORD_PROBE = `function measureNowrap(text, font) {
  const s = document.createElement('span');
  s.style.cssText = 'position:absolute;left:-9999px;top:0;white-space:nowrap;font:' + font;
  s.textContent = text;
  document.body.append(s);
  const w = s.getBoundingClientRect().width;
  s.remove();
  return w;
}
function wordRects(root, word) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node, target = null, offset = -1, rects = [];
  while ((node = walker.nextNode())) {
    const i = node.data.indexOf(word);
    if (i < 0) continue;
    const parent = node.parentElement;
    if (!parent || parent.closest('option, script, style, .visually-hidden')) continue;
    const range = document.createRange();
    range.setStart(node, i);
    range.setEnd(node, i + word.length);
    rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    if (!rects.length) continue;
    target = node; offset = i; break;
  }
  if (!target) return { found: false, text: root.textContent };
  const tops = [...new Set(rects.map((r) => Math.round(r.top)))];
  return { found: true, lines: tops.length, tops };
}
function probeMidword(selector, words) {
  const source = document.querySelector(selector);
  if (!source) return { missing: true };
  const cs = getComputedStyle(source);
  const probe = source.cloneNode(true);
  probe.style.cssText = [
    'position:absolute','left:0','top:0','visibility:hidden','pointer-events:none',
    'font:' + cs.font,
    'line-height:' + cs.lineHeight,
    'word-break:' + cs.wordBreak,
    'overflow-wrap:' + cs.overflowWrap,
    'line-break:' + cs.lineBreak,
    'white-space:' + cs.whiteSpace,
    'padding:0','margin:0','border:0','max-width:none','box-sizing:content-box'
  ].join(';');
  document.body.append(probe);
  const result = { missing: false, wordBreak: cs.wordBreak };
  try {
    for (const word of words) {
      const walker = document.createTreeWalker(probe, NodeFilter.SHOW_TEXT);
      let node, target = null, offset = -1;
      while ((node = walker.nextNode())) {
        const i = node.data.indexOf(word);
        if (i < 0) continue;
        const parent = node.parentElement;
        if (!parent || parent.closest('option, script, style, .visually-hidden')) continue;
        target = node; offset = i; break;
      }
      if (!target) { result[word] = { found: false, text: probe.textContent }; continue; }
      const prefix = target.data.slice(0, offset + 1);
      const tight = Math.max(8, Math.ceil(measureNowrap(prefix, cs.font) + 2));
      probe.style.width = tight + 'px';
      const measured = wordRects(probe, word);
      const nowrapParent = !!(target.parentElement && target.parentElement.classList.contains('phrase-nowrap'));
      result[word] = { ...measured, tightWidth: tight, nowrapParent };
      probe.style.width = '';
    }
  } finally {
    probe.remove();
  }
  return result;
}
function probeMetricWord(word) {
  const el = [...document.querySelectorAll('.delivery-metric')].find((n) => n.textContent.includes(word));
  if (!el) return { found: false };
  const cs = getComputedStyle(el);
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node, target = null, offset = -1;
  while ((node = walker.nextNode())) {
    const i = node.data.indexOf(word);
    if (i >= 0) { target = node; offset = i; break; }
  }
  if (!target) return { found: false, text: el.textContent, whiteSpace: cs.whiteSpace };
  const prefix = el.textContent.slice(0, el.textContent.indexOf(word) + 1);
  const tight = Math.max(8, Math.ceil(measureNowrap(prefix, cs.font) + 2));
  const parent = document.createElement('div');
  parent.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;width:' + tight + 'px;font:' + cs.font + ';white-space:normal;';
  const probe = el.cloneNode(true);
  parent.append(probe);
  document.body.append(parent);
  const measured = wordRects(probe, word);
  parent.remove();
  const natural = wordRects(el, word);
  return { found: true, lines: natural.lines, tightLines: measured.lines, whiteSpace: cs.whiteSpace, display: cs.display, tightWidth: tight };
}`;

async function midword(page, words, selector) {
  return evaluate(page, `${MIDWORD_PROBE}; probeMidword(${JSON.stringify(selector)}, ${JSON.stringify(words)})`);
}

function assertWordsOneLine(result, words, label) {
  expect(result.missing, label + " missing host").toBeFalsy();
  for (const word of words) {
    expect(result[word], label + " " + word).toEqual(expect.objectContaining({ found: true, lines: 1 }));
  }
}


async function setViewport(page, width, height) {
  await page.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
}

async function openView(page, base, id, view) {
  const loaded = Promise.race([
    page.once("Page.loadEventFired"),
    page.send("Page.navigate", { url: `${base}/#project=${id}&view=${view}` }).then(async (result) => {
      if (result.errorText) throw new Error(result.errorText);
      await new Promise((r) => setTimeout(r, 800));
    }),
  ]);
  await loaded;
  await evaluate(
    page,
    `document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))`,
  );
  await evaluate(page, `new Promise((r) => setTimeout(r, 120))`);
  const started = Date.now();
  while (Date.now() - started < 8000) {
    const ready = await evaluate(page, `!!document.querySelector('.refined-workbench') && !!document.querySelector('.project-full-name')`);
    if (ready) break;
    await evaluate(page, `new Promise((r) => setTimeout(r, 80))`);
  }
  return evaluate(page, MEASURE);
}

function assertNoWordBreak(metric, label) {
  expect(metric, label).toBeTruthy();
  expect(metric.wordBreak, label + " word-break").toBe("keep-all");
  expect(["normal", "break-spaces"], label + " overflow-wrap").not.toContain("anywhere");
  expect(metric.overflowWrap === "normal" || metric.overflowWrap === "anywhere" ? metric.overflowWrap : metric.overflowWrap).toBe("normal");
  expect(metric.lineBreak === "strict" || metric.lineBreak === "auto").toBeTruthy();
}

function assertContextFullyVisible(metric, snippet) {
  expect(metric.lastText).toContain(snippet);
  expect(metric.last).toBeTruthy();
  expect(metric.footer).toBeTruthy();
  expect(metric.last.bottom).toBeLessThanOrEqual(metric.footer.top + 1.5);
  expect(metric.explorer.scrollHeight).toBeLessThanOrEqual(metric.explorer.clientHeight + 2);
  expect(metric.doc.scrollWidth).toBeLessThanOrEqual(metric.doc.clientWidth + 1);
}

it("fits left-rail help and keeps panes usable at desktop widths in headless Chrome", async () => {
  const index = path.resolve("dist-v10/index.html");
  await fs.access(index);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ontology-responsive-"));
  let preview;
  let chrome;
  let page;
  try {
    const dataDirectory = path.join(dir, "data");
    const store = new ProjectStore(dataDirectory);
    await store.init();
    const project = await store.create({
      name: NAME,
      source: "native",
      sourceName: "layout-fixture.yaml",
      warnings: [],
      model: demoModel(),
    });
    const id = project.id;
    preview = await startPreview({
      dataDirectory,
      staticDirectory: path.resolve("dist-v10"),
      port: 0,
    });
    const home = await fetch(preview.url);
    expect(home.status).toBe(200);
    chrome = await launchChrome(path.join(dir, "chrome"));
    page = await openPage(chrome.port);

    await setViewport(page, 1280, 713);
    const relations = await openView(page, preview.url, id, "relations");
    expect(relations.wrap.text).toBe(NAME);
    assertContextFullyVisible(relations, "业务对象与标识键");
    expect(relations.rail.width).toBeGreaterThanOrEqual(196);
    const railName = await phrases(page, ["验收"], ".project-full-name");
    assertWordsOneLine(railName, ["验收"], "1280 project name");
    const railId = await phrases(page, ["标识键"], ".navigation-context");
    assertWordsOneLine(railId, ["标识键"], "1280 relations rail");

    const delivery = await openView(page, preview.url, id, "delivery");
    assertContextFullyVisible(delivery, "以及本地变化记录");
    expect(delivery.deliveryOverlap).toBe(false);
    const useWord = await phrases(page, ["使用", "审核状态"], ".navigation-context");
    assertWordsOneLine(useWord, ["使用", "审核状态"], "1280 delivery rail");

    const terms = await openView(page, preview.url, id, "terms");
    expect(terms.doc.scrollWidth).toBeLessThanOrEqual(terms.doc.clientWidth + 1);
    if (terms.check && terms.save) {
      expect(terms.commandOverlap).toBe(false);
      expect(terms.commandRow).toBe(true);
    }
    expect(terms.pane.width).toBeGreaterThanOrEqual(260);
    expect(terms.rail.width).toBeGreaterThanOrEqual(196);

    await openView(page, preview.url, id, "relations");
    await evaluate(page, `document.querySelector('.desktop-app').classList.add('large')`);
    await evaluate(page, `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    const largeRelations = await evaluate(page, MEASURE);
    assertContextFullyVisible(largeRelations, "业务对象与标识键");
    await openView(page, preview.url, id, "delivery");
    await evaluate(page, `document.querySelector('.desktop-app').classList.add('compact')`);
    await evaluate(page, `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    const compactDelivery = await evaluate(page, MEASURE);
    assertContextFullyVisible(compactDelivery, "以及本地变化记录");
    expect(compactDelivery.deliveryOverlap).toBe(false);
    await evaluate(page, `document.querySelector('.desktop-app').classList.remove('compact')`);
    await evaluate(page, `document.querySelector('.desktop-app').classList.remove('large')`);

    await setViewport(page, 1024, 713);
    const narrow = await openView(page, preview.url, id, "relations");
    expect(narrow.doc.scrollWidth).toBeLessThanOrEqual(narrow.doc.clientWidth + 1);
    expect(narrow.rail.width).toBeGreaterThanOrEqual(196);
    expect(narrow.pane.width).toBeGreaterThanOrEqual(260);
    expect(narrow.lastText).toContain("业务对象与标识键");
    expect(narrow.last.bottom).toBeLessThanOrEqual(narrow.footer.top + 1.5);
    expect(narrow.captionVisible, "version visible at 1024").toBe(true);
    expect(narrow.captionClip?.text, "short or full version label").toContain(VERSION);
    const objectWrap = await phrases(page, ["对象", "标识键"], ".mapping-evidence");
    assertWordsOneLine(objectWrap, ["对象", "标识键"], "1024 evidence natural");
    const objectProbe = await midword(page, ["对象", "标识键"], ".mapping-evidence p");
    assertWordsOneLine(objectProbe, ["对象", "标识键"], "1024 evidence tight probe");

    const narrowTermsOpen = await openView(page, preview.url, id, "terms");
    await ensureInspectorAndField(page);
    const narrowTerms = await evaluate(page, MEASURE);
    expect(narrowTermsOpen.doc.scrollWidth).toBeLessThanOrEqual(narrowTermsOpen.doc.clientWidth + 1);
    expect(narrowTerms.doc.scrollWidth).toBeLessThanOrEqual(narrowTerms.doc.clientWidth + 1);
    expect(narrowTerms.captionVisible, "version visible on terms at 1024").toBe(true);
    expect(narrowTerms.captionClip?.text).toContain(VERSION);
    expect(narrowTerms.inspectorCommandOverlap, "inspector must not cover commands").toBe(false);
    if (narrowTerms.save && narrowTerms.inspector) {
      expect(narrowTerms.save.bottom).toBeLessThanOrEqual(narrowTerms.inspector.top + 1.5);
    }
    if (narrowTerms.appearance && narrowTerms.inspector) {
      expect(narrowTerms.appearance.bottom).toBeLessThanOrEqual(narrowTerms.inspector.top + 1.5);
    }
    await evaluate(page, `document.querySelector('.task-view-heading').style.paddingBottom = '36px'`);
    await evaluate(page, `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    const taller = await evaluate(page, MEASURE);
    expect(taller.inspectorCommandOverlap, "inspector follows taller heading").toBe(false);
    if (taller.save && taller.inspector) {
      expect(taller.save.bottom).toBeLessThanOrEqual(taller.inspector.top + 1.5);
    }
    if (taller.appearance && taller.inspector) {
      expect(taller.appearance.bottom).toBeLessThanOrEqual(taller.inspector.top + 1.5);
    }
    await evaluate(page, `document.querySelector('.task-view-heading').style.paddingBottom = ''`);
    await evaluate(page, `document.querySelector('.desktop-menubar').style.letterSpacing = '0.8px'`);
    await evaluate(page, `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    const stressedCaption = await evaluate(page, MEASURE);
    expect(stressedCaption.captionVisible, "version still in viewport when menubar glyphs widen").toBe(true);
    expect(stressedCaption.captionClip?.text).toContain(VERSION);
    expect(stressedCaption.doc.scrollWidth).toBeLessThanOrEqual(stressedCaption.doc.clientWidth + 1);
    await evaluate(page, `document.querySelector('.desktop-menubar').style.letterSpacing = ''`);

    await evaluate(page, `document.querySelector('[aria-label="收起详情面板"]')?.click()`);
    await evaluate(page, `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    const closed = await evaluate(page, MEASURE);
    expect(closed.inspector).toBeNull();
    expect(closed.save).toBeTruthy();
    expect(closed.captionVisible).toBe(true);
    expect(closed.commandRow).toBe(true);
    expect(closed.doc.scrollWidth).toBeLessThanOrEqual(closed.doc.clientWidth + 1);

    await openView(page, preview.url, id, "delivery");
    const deliveryMetric = await evaluate(page, `${MIDWORD_PROBE}; probeMetricWord('组')`);
    expect(deliveryMetric.found, "delivery metric 组").toBe(true);
    expect(deliveryMetric.lines, "组 stays with 待处理 N 组").toBe(1);
    expect(deliveryMetric.tightLines, "组 stays together when the cell is tight").toBe(1);

    const sizes = [[1440, 813, "1440"], [1920, 1072, "1920"], [1024, 713, "1024-hint"], [1280, 713, "1280-hint"]];
    for (const [width, height, label] of sizes) {
      await setViewport(page, width, height);
      const wide = await openView(page, preview.url, id, "delivery");
      assertContextFullyVisible(wide, "以及本地变化记录");
      expect(wide.deliveryOverlap).toBe(false);
      expect(wide.pane.width).toBeGreaterThanOrEqual(260);
      expect(wide.doc.scrollWidth).toBeLessThanOrEqual(wide.doc.clientWidth + 1);
      await openView(page, preview.url, id, "terms");
      await ensureInspectorAndField(page);
      const hintNatural = await phrases(page, ["读取", "业务行"], ".selected-field-editor .property-hint");
      assertWordsOneLine(hintNatural, ["读取", "业务行"], label + " hint natural");
      const hintProbe = await midword(page, ["读取", "业务行", "使用"], ".selected-field-editor .property-hint");
      assertWordsOneLine(hintProbe, ["读取", "业务行", "使用"], label + " hint tight probe");
    }

  } finally {
    try { page?.close(); } catch {}
    if (chrome?.child) {
      chrome.child.kill("SIGKILL");
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 1500);
        chrome.child.once("exit", () => { clearTimeout(timer); resolve(); });
      });
    }
    try { await preview?.close(); } catch {}
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}, 120000);
