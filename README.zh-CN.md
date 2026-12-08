# 语义工作台 Ontology Workbench · 0.7.0-dev.1

[English](README.md) · **简体中文** · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md) · [Русский](README.ru.md)

基于 [NVIDIA/auto-ontology](https://github.com/NVIDIA/auto-ontology)（Apache-2.0）的独立 Windows 桌面软件（Electron），内置本地 AI，开箱即用。不是 NVIDIA 官方产品。

**最新发行版:** [v0.7.0-dev.1](https://github.com/gatesenman/ontology-workbench/releases/tag/v0.7.0-dev.1) (预发布)

基于 [NVIDIA/auto-ontology](https://github.com/NVIDIA/auto-ontology)（Apache-2.0）的独立 Windows 桌面软件（Electron），内置本地 AI，开箱即用。不是 NVIDIA 官方产品。

1. 打开本仓库右侧的 **Releases**（或访问 `https://github.com/gatesenman/ontology-workbench/releases`），选择最新版本，例如 `v0.7.0-dev.1`。
2. 在 **Assets** 中下载其一：
- `Ontology-Workbench-Dev-<版本>-win-x64.exe`：安装程序（推荐）。双击运行，可选择安装目录，会创建桌面快捷方式；卸载不会删除你的项目数据。
- `Ontology-Workbench-Dev-<版本>-win-x64.zip`：解压即用版。完整解压后运行 `语义工作台 Ontology Workbench.exe`。
3. （可选）用 `SHA256SUMS.txt` 校验：PowerShell 中执行 `Get-FileHash .\文件名 -Algorithm SHA256`，与文件中的值比对。

说明：
- 安装包约 1.2 GB，已内置 Electron 运行时、SQLite、Qwen2.5-1.5B 本地模型和 CPU 推理引擎，无需另装 Node/Python/数据库/AI。在线模型仅在应用内预览并经你同意后才会使用。
- 安装包由 GitHub Actions（`.github/workflows/release.yml`）在 Windows 构建机上自动构建、测试和校验后发布，不是手动上传的本地包。
- 这是**未签名的开发测试版**：Windows 可能弹出 SmartScreen 提示（点“更多信息 → 仍要运行”）。尚未完成 Windows 实机安装/升级/卸载人工验收，不是正式企业发行版。

## 界面截图

![欢迎页与空的本地项目列表，含入门向导](docs/screenshots/01-welcome.png)

*欢迎页与空的本地项目列表，含入门向导*

![「新建本地项目」对话框：项目名称、取消与创建并打开](docs/screenshots/02-new-project.png)

*「新建本地项目」对话框：项目名称、取消与创建并打开*

![「使用指南与关于」对话框：操作顺序与软件说明](docs/screenshots/03-user-guide.png)

*「使用指南与关于」对话框：操作顺序与软件说明*

## 安装

1. 打开本仓库右侧的 **Releases**（或访问 `https://github.com/gatesenman/ontology-workbench/releases`），选择最新版本，例如 `v0.7.0-dev.1`。
2. 在 **Assets** 中下载其一：
   - `Ontology-Workbench-Dev-<版本>-win-x64.exe`：安装程序（推荐）。双击运行，可选择安装目录，会创建桌面快捷方式；卸载不会删除你的项目数据。
   - `Ontology-Workbench-Dev-<版本>-win-x64.zip`：解压即用版。完整解压后运行 `语义工作台 Ontology Workbench.exe`。
3. （可选）用 `SHA256SUMS.txt` 校验：PowerShell 中执行 `Get-FileHash .\文件名 -Algorithm SHA256`，与文件中的值比对。

说明：
- 安装包约 1.2 GB，已内置 Electron 运行时、SQLite、Qwen2.5-1.5B 本地模型和 CPU 推理引擎，无需另装 Node/Python/数据库/AI。在线模型仅在应用内预览并经你同意后才会使用。
- 安装包由 GitHub Actions（`.github/workflows/release.yml`）在 Windows 构建机上自动构建、测试和校验后发布，不是手动上传的本地包。
- 这是**未签名的开发测试版**：Windows 可能弹出 SmartScreen 提示（点“更多信息 → 仍要运行”）。尚未完成 Windows 实机安装/升级/卸载人工验收，不是正式企业发行版。

## 相关文档

- [许可证文件](LICENSE)

## 贡献

欢迎通过 Issue 和 Pull Request 参与，详见 [CONTRIBUTING.md](CONTRIBUTING.md)。安全问题请按 [SECURITY.md](SECURITY.md) 私下报告。参与时请遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。

## 安全

请通过 [GitHub Security Advisories](https://github.com/gatesenman/ontology-workbench/security/advisories/new) 私下报告安全漏洞，不要在公开 Issue 中报告。详见 [SECURITY.md](SECURITY.md)。

## 许可证

本项目使用 Apache-2.0 许可证。详见 [LICENSE](LICENSE) 文件。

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

