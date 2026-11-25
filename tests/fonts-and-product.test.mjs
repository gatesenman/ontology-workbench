import { it, expect } from "vitest";
import { promises as fs } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import os from "node:os";
import { startPreview } from "../dist-node-v10/preview/server.js";
const read = (f) => fs.readFile(f, "utf8");
it("redistributes the exact real TTF with CC-BY-4.0 attribution and original code license", async () => {
  const font = await fs.readFile("src/renderer/assets/codicon.ttf");
  expect(
    font.equals(
      await fs.readFile("node_modules/@vscode/codicons/dist/codicon.ttf"),
    ),
  ).toBe(true);
  expect(font.readUInt32BE(0)).toBe(0x10000);
  const manifest = JSON.parse(await read("resources/font-icons/manifest.json"));
  expect(manifest.fontSha256).toBe(
    createHash("sha256").update(font).digest("hex"),
  );
  expect(manifest.license).toBe("CC-BY-4.0");
  expect(await read("resources/font-icons/LICENSE")).toContain(
    "Attribution 4.0 International",
  );
  expect(await read("resources/font-icons/LICENSE-CODE")).toContain(
    "Microsoft Corporation",
  );
});
it("uses local @font-face with explicit known glyphs instead of emoji or SVG stand-ins", async () => {
  const css = await read("src/renderer/icons.css");
  expect(css).toContain("@font-face");
  expect(css).toContain("./assets/codicon.ttf");
  expect(css).not.toMatch(/url\(["']?https?:/);
  const manifest = JSON.parse(await read("resources/font-icons/manifest.json"));
  for (const n of manifest.glyphs)
    expect(css).toContain(".codicon-" + n + "::before");
  const icon = await read("src/renderer/Icon.tsx");
  expect(icon).toContain('aria-hidden="true"');
  expect(icon).not.toContain("<svg");
});
it("keeps core sandbox and CSP restrictions while allowing only same-origin font loading", async () => {
  expect(await read("index.html")).toContain("font-src 'self'");
  const main = await read("src/electron/main.ts");
  for (const setting of [
    "sandbox: true",
    "contextIsolation: true",
    "nodeIntegration: false",
    "webSecurity: true",
    '".ttf": "font/ttf"',
  ])
    expect(main).toContain(setting);
});
it("keeps installation identity stable and visible product names coherent", async () => {
  const pkg = JSON.parse(await read("package.json"));
  expect(pkg.name).toBe("ontology-workbench-desktop");
  expect(pkg.build.appId).toBe("local.ontology.workbench.dev");
  expect(pkg.build.productName).toBe("语义工作台 Ontology Workbench");
  expect(pkg.build.nsis.shortcutName).toBe(pkg.build.productName);
  expect(pkg.build.nsis.uninstallDisplayName).toContain(pkg.build.productName);
  expect(pkg.build.nsis.runAfterFinish).toBe(false);
  expect(await read("src/electron/main.ts")).not.toContain("app.setName(");
});
it("ships readable offline user guides and full font notices inside help content", async () => {
  const help = JSON.parse(await read("src/renderer/help-content.json"));
  expect(help.guides).toHaveLength((await fs.readdir("user-guide")).filter(name=>name.endsWith(".txt")).length);
  expect(help.guides.find(g=>g.name.includes("本次视觉迭代")).text).toContain("相同的建议不能采纳");
  expect(help.guides.find(g=>g.name.includes("本轮真实AI辅助")).text).toContain("规则审查");
  expect(help.guides.find((g) => g.name.includes("验收")).text).toContain(
    "Windows",
  );
  expect(
    help.licenses.find((l) => l.name === "Codicons · LICENSE").text,
  ).toContain("Attribution 4.0");
  expect(
    help.licenses.find((l) => l.name === "Codicons · NOTICE.txt").text,
  ).toContain("font is redistributed byte-for-byte unchanged");
  expect(await read("src/renderer/product.ts")).toContain(JSON.parse(await read("package.json")).version);
});
it("serves real font bytes with the correct MIME and restrictive font CSP over actual loopback HTTP", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ontology-font-http-"));
  let preview;
  try {
    const statics = path.join(dir, "static");
    await fs.mkdir(statics);
    const font = await fs.readFile("src/renderer/assets/codicon.ttf");
    await fs.writeFile(path.join(statics, "codicon.ttf"), font);
    preview = await startPreview({
      dataDirectory: path.join(dir, "data"),
      staticDirectory: statics,
      port: 0,
    });
    const response = await fetch(preview.url + "/codicon.ttf");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("font/ttf");
    expect(response.headers.get("content-security-policy")).toContain(
      "font-src 'self'",
    );
    expect(Buffer.from(await response.arrayBuffer()).equals(font)).toBe(true);
  } finally {
    await preview?.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
});
