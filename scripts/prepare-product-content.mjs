import { promises as fs } from "node:fs";
import path from "node:path";
const pkg = JSON.parse(await fs.readFile("package.json", "utf8"));
const guides = [];
for (const name of (await fs.readdir("user-guide")).sort()) {
  if (!name.endsWith(".txt")) continue;
  guides.push({
    name: name.replace(/^\d+-/, "").replace(".txt", ""),
    text: (await fs.readFile("user-guide/" + name, "utf8")).replace(
      /^\uFEFF/,
      "",
    ),
  });
}
const licenses = [];
for (const name of (await fs.readdir("resources/dependency-licenses")).sort()) {
  licenses.push({
    name,
    text: await fs.readFile(
      path.join("resources/dependency-licenses", name),
      "utf8",
    ),
  });
}
licenses.unshift({
  name: "应用与 NVIDIA 上游 · Apache-2.0",
  text: await fs.readFile("LICENSE", "utf8"),
});
for (const name of ["NOTICE.txt", "LICENSE", "LICENSE-CODE"])
  licenses.push({
    name: "Codicons · " + name,
    text: await fs.readFile("resources/font-icons/" + name, "utf8"),
  });
for(const name of ["NOTICE.txt","LICENSE-Qwen.txt","LICENSE-llama.cpp.txt","LICENSE-GPL-3.txt","NOTICE-MinGW-w64.txt","NOTICE-GCC.txt"]){try{licenses.push({name:"内置模型与 CPU 引擎 · "+name,text:await fs.readFile("resources/local-model/"+name,"utf8")});}catch{/* Build-time missing notice caught by offline bundle checks. */}}
licenses.push({
  name: "Electron / Chromium 完整许可位置",
  text: "Electron 和 Chromium 的完整第三方许可随 electron-builder 分发，位于应用安装目录的 LICENSE.electron.txt / LICENSES.chromium.html。运行时和字体均内置，不需要在线读取。图标署名与原始 CC-BY-4.0 / MIT 全文已在本窗口提供。",
});
await fs.writeFile(
  "src/renderer/help-content.json",
  JSON.stringify({ guides, licenses }, null, 2) + "\n",
);
await fs.writeFile(
  "src/renderer/product.ts",
  `// Generated from package.json by prepare-product-content.mjs.\nexport const product = ${JSON.stringify({ name: "语义工作台", englishName: "Ontology Workbench", displayName: pkg.build.productName, version: pkg.version, copyright: pkg.build.copyright, storageIdentity: pkg.name }, null, 2)} as const;\n`,
);
