// Build-time only. Unmodified font, explicit local subset CSS and upstream attribution.
import { promises as fs } from "node:fs";
import { createHash } from "node:crypto";
const root = "node_modules/@vscode/codicons";
const pkg = JSON.parse(await fs.readFile(root + "/package.json", "utf8"));
const names = [
  "add",
  "folder-opened",
  "save",
  "export",
  "beaker",
  "sparkle",
  "book",
  "settings-gear",
  "ellipsis",
  "refresh",
  "chevron-down",
  "chevron-right",
  "database",
  "table",
  "symbol-class",
  "pass",
  "circle-outline",
  "references",
  "symbol-namespace",
  "close",
  "loading",
  "warning",
  "error",
  "info",
  "check",
  "shield",
  "circle-filled",
  "history",
  "search",
  "file-code",
  "key",
  "eye",
  "debug-stop",
  "play",
  "package",
  "verified",
  "question",
  "edit",
  "files",
  "project",
  "checklist",
];
const upstream = await fs.readFile(root + "/dist/codicon.css", "utf8");
const glyphs = {};
for (const name of names) {
  const match = upstream.match(
    new RegExp(
      "\\.codicon-" + name + ':before \\{ content: "(\\\\[a-f0-9]+)" \\}',
    ),
  );
  if (!match) throw new Error("Missing upstream glyph " + name);
  glyphs[name] = match[1];
}
await fs.mkdir("src/renderer/assets", { recursive: true });
const font = await fs.readFile(root + "/dist/codicon.ttf");
await fs.writeFile("src/renderer/assets/codicon.ttf", font);
const css =
  `/* Codicons ${pkg.version}, Microsoft Corporation, CC-BY-4.0. Font unchanged; CSS selection adapted. See About / Third-party licenses. */\n@font-face{font-family:"Workbench Codicons";src:url("./assets/codicon.ttf") format("truetype");font-weight:normal;font-style:normal;font-display:block;}\n.codicon{font-family:"Workbench Codicons"!important;font-style:normal;font-weight:normal;font-size:16px;line-height:1;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;vertical-align:-2px;text-transform:none;letter-spacing:0;user-select:none;speak:never;}\n` +
  Object.entries(glyphs)
    .map(([n, g]) => `.codicon-${n}::before{content:"${g}"}`)
    .join("\n") +
  "\n";
await fs.writeFile("src/renderer/icons.css", css);
await fs.writeFile(
  "src/renderer/Icon.tsx",
  `import React from "react";\nimport "./icons.css";\nexport const iconNames = ${JSON.stringify(names)} as const;\nexport type IconName = (typeof iconNames)[number];\nexport function Icon({name,spin=false}:{name:IconName;spin?:boolean}){return <span aria-hidden="true" className={\`codicon codicon-\${name}\${spin?" icon-spin":""}\`}/>;}\n`,
);
await fs.mkdir("resources/font-icons", { recursive: true });
for (const name of ["LICENSE", "LICENSE-CODE"])
  await fs.copyFile(root + "/" + name, "resources/font-icons/" + name);
const notice = `Codicons ${pkg.version}\nCopyright (c) Microsoft Corporation and contributors.\nSource: https://github.com/microsoft/vscode-codicons\nFont and icon artwork: Creative Commons Attribution 4.0 International (CC-BY-4.0).\nhttps://creativecommons.org/licenses/by/4.0/\nCode: MIT (LICENSE-CODE).\nThe font is redistributed byte-for-byte unchanged. Application CSS selects and renames the font family for local-only use. No Microsoft endorsement or trademark rights are implied.\n`;
await fs.writeFile("resources/font-icons/NOTICE.txt", notice);
await fs.writeFile(
  "resources/font-icons/manifest.json",
  JSON.stringify(
    {
      name: pkg.name,
      version: pkg.version,
      license: pkg.license,
      fontSha256: createHash("sha256").update(font).digest("hex"),
      fontBytes: font.length,
      glyphs: names,
      attribution: notice,
    },
    null,
    2,
  ) + "\n",
);
console.log(
  `Bundled ${names.length} named glyphs from unchanged ${font.length}-byte font; ${pkg.license}`,
);
