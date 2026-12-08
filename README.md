# ontology-workbench

**English** · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md) · [Русский](README.ru.md)

Ontology Workbench (语义工作台) — a desktop app based on NVIDIA/auto-ontology

**Latest release:** [v0.7.0-dev.1](https://github.com/gatesenman/ontology-workbench/releases/tag/v0.7.0-dev.1) (pre-release)

Ontology Workbench (语义工作台) — a desktop app based on NVIDIA/auto-ontology

## Screenshots

![Welcome and empty local project list, with the getting-started guide](docs/screenshots/01-welcome.png)

*Welcome and empty local project list, with the getting-started guide*

![New local project dialog: project name, Cancel, and Create and open](docs/screenshots/02-new-project.png)

*New local project dialog: project name, Cancel, and Create and open*

![User guide and about dialog, with workflow notes and licenses](docs/screenshots/03-user-guide.png)

*User guide and about dialog, with workflow notes and licenses*

## Installation

1. Open **Releases** on the right of this repository (or go to `https://github.com/gatesenman/ontology-workbench/releases`) and pick the latest version, for example `v0.7.0-dev.1`.
2. In **Assets**, download one of:
   - `Ontology-Workbench-Dev-<version>-win-x64.exe`: the installer (recommended). Double-click to run, choose an install directory, and a desktop shortcut is created. Uninstalling does not delete your project data.
   - `Ontology-Workbench-Dev-<version>-win-x64.zip`: a zip you unpack and run. After a full extract, run `语义工作台 Ontology Workbench.exe`.
3. (Optional) Verify with `SHA256SUMS.txt`: in PowerShell run `Get-FileHash .\filename -Algorithm SHA256` and compare it with the value in the file.

Notes:
- The installer is about 1.2 GB and already bundles the Electron runtime, SQLite, the Qwen2.5-1.5B local model, and a CPU inference engine. You do not need to install Node, Python, a database, or an AI stack separately. Online models are used only after an in-app preview and your consent.
- The installer is built, tested, and checked automatically by GitHub Actions (`.github/workflows/release.yml`) on a Windows runner, not a manually uploaded local package.
- This is an **unsigned development test build**: Windows may show a SmartScreen prompt (click “More info → Run anyway”). Hands-on Windows install / upgrade / uninstall acceptance is not finished, and this is not a formal enterprise release.

## Documentation

- [License file](LICENSE)

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Please report security issues privately as described in [SECURITY.md](SECURITY.md), and follow [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) when participating.

## Security

Please report vulnerabilities privately via [GitHub Security Advisories](https://github.com/gatesenman/ontology-workbench/security/advisories/new). Do not open public issues for security reports. See [SECURITY.md](SECURITY.md).

## License

This project is licensed under the Apache-2.0 license. See the [LICENSE](LICENSE) file for details.

## 版本检查与更新

- **当前版本**：见本仓库 `package.json` / `VERSION` / 应用关于对话框中的版本号。
- **检查最新版**：打开 [GitHub Releases](https://github.com/gatesenman/ontology-workbench/releases/latest)，或在桌面应用中使用 **帮助 → 检查更新…**（若提供）。
- **在线更新**：桌面安装版可从关于/帮助入口下载最新 Release 安装包并打开安装；库与 CLI 请使用对应包管理器或 `git pull` 后按文档重新安装。
- **命令行检查（可选）**：

```bash
curl -s https://api.github.com/repos/gatesenman/ontology-workbench/releases/latest | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('tag_name'), d.get('html_url'))"
```

## 版权说明

Copyright © 2026 gaosichun540（ken · https://x.com/gaosichun540）

