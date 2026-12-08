# 語義工作檯 Ontology Workbench · 0.7.0-dev.1

[English](README.md) · [简体中文](README.zh-CN.md) · **繁體中文** · [日本語](README.ja.md) · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md) · [Русский](README.ru.md)

基於 [NVIDIA/auto-ontology](https://github.com/NVIDIA/auto-ontology)（Apache-2.0）的獨立 Windows 桌面軟體（Electron），內建本地 AI，開箱即用。不是 NVIDIA 官方產品。

**最新發行版:** [v0.7.0-dev.1](https://github.com/gatesenman/ontology-workbench/releases/tag/v0.7.0-dev.1) (預先發行)

基於 [NVIDIA/auto-ontology](https://github.com/NVIDIA/auto-ontology)（Apache-2.0）的獨立 Windows 桌面軟體（Electron），內建本地 AI，開箱即用。不是 NVIDIA 官方產品。

1. 打開本倉庫右側的 **Releases**（或訪問 `https://github.com/gatesenman/ontology-workbench/releases`），選擇最新版本，例如 `v0.7.0-dev.1`。
2. 在 **Assets** 中下載其一：
- `Ontology-Workbench-Dev-<版本>-win-x64.exe`：安裝程序（推薦）。雙擊運行，可選擇安裝目錄，會創建桌面快捷方式；解除安裝不會刪除你的項目資料。
- `Ontology-Workbench-Dev-<版本>-win-x64.zip`：解壓即用版。完整解壓後運行 `語義工作檯 Ontology Workbench.exe`。
3. （可選）用 `SHA256SUMS.txt` 校驗：PowerShell 中執行 `Get-FileHash .\文件名 -Algorithm SHA256`，與文件中的值比對。

說明：
- 安裝包約 1.2 GB，已內建 Electron 運行時、SQLite、Qwen2.5-1.5B 本地模型和 CPU 推理引擎，無需另裝 Node/Python/資料庫/AI。在線模型僅在應用內預覽並經你同意後才會使用。
- 安裝包由 GitHub Actions（`.github/workflows/release.yml`）在 Windows 構建機上自動構建、測試和校驗後發布，不是手動上傳的本地包。
- 這是**未籤名的開發測試版**：Windows 可能彈出 SmartScreen 提示（點「更多資訊 → 仍要運行」）。尚未完成 Windows 實機安裝/升級/解除安裝人工驗收，不是正式企業發行版。

## 介面截圖

![歡迎頁與空的本地專案列表，含入門導覽](docs/screenshots/01-welcome.png)

*歡迎頁與空的本地專案列表，含入門導覽*

![「新建本地專案」對話框：專案名稱、取消與建立並開啟](docs/screenshots/02-new-project.png)

*「新建本地專案」對話框：專案名稱、取消與建立並開啟*

![「使用指南與關於」對話框：操作順序與軟體說明](docs/screenshots/03-user-guide.png)

*「使用指南與關於」對話框：操作順序與軟體說明*

## 安裝

1. 打開本倉庫右側的 **Releases**（或訪問 `https://github.com/gatesenman/ontology-workbench/releases`），選擇最新版本，例如 `v0.7.0-dev.1`。
2. 在 **Assets** 中下載其一：
   - `Ontology-Workbench-Dev-<版本>-win-x64.exe`：安裝程序（推薦）。雙擊運行，可選擇安裝目錄，會創建桌面快捷方式；解除安裝不會刪除你的項目資料。
   - `Ontology-Workbench-Dev-<版本>-win-x64.zip`：解壓即用版。完整解壓後運行 `語義工作檯 Ontology Workbench.exe`。
3. （可選）用 `SHA256SUMS.txt` 校驗：PowerShell 中執行 `Get-FileHash .\文件名 -Algorithm SHA256`，與文件中的值比對。

說明：
- 安裝包約 1.2 GB，已內建 Electron 運行時、SQLite、Qwen2.5-1.5B 本地模型和 CPU 推理引擎，無需另裝 Node/Python/資料庫/AI。在線模型僅在應用內預覽並經你同意後才會使用。
- 安裝包由 GitHub Actions（`.github/workflows/release.yml`）在 Windows 構建機上自動構建、測試和校驗後發布，不是手動上傳的本地包。
- 這是**未籤名的開發測試版**：Windows 可能彈出 SmartScreen 提示（點「更多資訊 → 仍要運行」）。尚未完成 Windows 實機安裝/升級/解除安裝人工驗收，不是正式企業發行版。

## 相關文件

- [許可證文件](LICENSE)

## 貢獻

歡迎透過 Issue 和 Pull Request 參與，詳見 [CONTRIBUTING.md](CONTRIBUTING.md)。安全問題請按 [SECURITY.md](SECURITY.md) 私下回報。參與時請遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。

## 安全性

請透過 [GitHub Security Advisories](https://github.com/gatesenman/ontology-workbench/security/advisories/new) 私下回報安全漏洞，不要在公開 Issue 中回報。詳見 [SECURITY.md](SECURITY.md)。

## 授權條款

本專案使用 Apache-2.0 授權條款。詳見 [LICENSE](LICENSE) 檔案。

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

