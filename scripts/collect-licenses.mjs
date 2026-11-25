import { promises as fs } from "node:fs";
import path from "node:path";
const lock = JSON.parse(await fs.readFile("package-lock.json", "utf8"));
const out = "resources/dependency-licenses";
await fs.mkdir(out, { recursive: true });
const manifest = [];
for (const [location, entry] of Object.entries(lock.packages)) {
  if (!location || entry.dev || !location.startsWith("node_modules/")) continue;
  const metadata = JSON.parse(
    await fs.readFile(path.join(location, "package.json"), "utf8"),
  );
  const files = (await fs.readdir(location)).filter((name) =>
    /^(licen[sc]e|notice|copying)(\.|$)/i.test(name),
  );
  for (const name of files) {
    const stat = await fs.stat(path.join(location, name));
    if (stat.isFile())
      await fs.copyFile(
        path.join(location, name),
        path.join(out, metadata.name.replaceAll("/", "__") + "-" + name),
      );
  }
  manifest.push({
    name: metadata.name,
    version: metadata.version,
    declaredLicense: metadata.license,
    source: metadata.repository,
    licenseFiles: files,
    integrity: entry.integrity,
  });
}
const icons = JSON.parse(
  await fs.readFile("resources/font-icons/manifest.json", "utf8"),
);
manifest.push({
  name: icons.name,
  version: icons.version,
  declaredLicense: icons.license,
  source: "https://github.com/microsoft/vscode-codicons",
  licenseFiles: [
    "font-icons/LICENSE",
    "font-icons/LICENSE-CODE",
    "font-icons/NOTICE.txt",
  ],
  fontSha256: icons.fontSha256,
  staticAsset: true,
});
await fs.writeFile(
  "resources/dependencies.json",
  JSON.stringify(manifest, null, 2) + "\n",
);
process.stdout.write(
  `Collected runtime notices for ${manifest.length} installed packages. Electron notices are supplied by electron-builder.\n`,
);
