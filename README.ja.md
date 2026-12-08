# ontology-workbench

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · **日本語** · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md) · [Русский](README.ru.md)

語義工作台 Ontology Workbench — NVIDIA/auto-ontology に基づくデスクトップアプリ

**最新リリース:** [v0.7.0-dev.1](https://github.com/gatesenman/ontology-workbench/releases/tag/v0.7.0-dev.1) (プレリリース)

語義工作台 Ontology Workbench — NVIDIA/auto-ontology に基づくデスクトップアプリ

## スクリーンショット

![ウェルカム画面と空のローカルプロジェクト一覧、入門ガイド付き](docs/screenshots/01-welcome.png)

*ウェルカム画面と空のローカルプロジェクト一覧、入門ガイド付き*

![「ローカルプロジェクトを新規作成」ダイアログ：プロジェクト名、キャンセル、作成して開く](docs/screenshots/02-new-project.png)

*「ローカルプロジェクトを新規作成」ダイアログ：プロジェクト名、キャンセル、作成して開く*

![「使用ガイドとバージョン情報」ダイアログ：操作手順とソフトウェア説明](docs/screenshots/03-user-guide.png)

*「使用ガイドとバージョン情報」ダイアログ：操作手順とソフトウェア説明*

## インストール

1. 本リポジトリ右側の **Releases** を開く（または `https://github.com/gatesenman/ontology-workbench/releases` へ行き）、最新版（例：`v0.7.0-dev.1`）を選びます。
2. **Assets** から次のいずれかをダウンロードします：
   - `Ontology-Workbench-Dev-<バージョン>-win-x64.exe`：インストーラー（推奨）。ダブルクリックで実行し、インストール先を選べます。デスクトップショートカットが作られます。アンインストールしてもプロジェクトデータは削除されません。
   - `Ontology-Workbench-Dev-<バージョン>-win-x64.zip`：解凍して使う版。完全に展開したあと `语义工作台 Ontology Workbench.exe` を実行します。
3. （任意）`SHA256SUMS.txt` で検証：PowerShell で `Get-FileHash .\ファイル名 -Algorithm SHA256` を実行し、ファイル内の値と比較します。

説明：
- インストーラーは約 1.2 GB で、Electron ランタイム、SQLite、Qwen2.5-1.5B ローカルモデル、CPU 推論エンジンがすでに入っています。Node / Python / データベース / AI を別に入れる必要はありません。オンラインモデルは、アプリ内プレビューのうえ同意したあとでのみ使われます。
- インストーラーは GitHub Actions（`.github/workflows/release.yml`）が Windows 構築機で自動構築・テスト・検証したうえで公開したもので、手動アップロードのローカルパッケージではありません。
- これは**未署名の開発テスト版**です。Windows が SmartScreen を出すことがあり（「詳細情報 → 実行する」をクリック）、Windows 実機でのインストール / アップグレード / アンインストールの人手による受け入れはまだ終わっておらず、正式な企業向け発行版ではありません。

## 関連ドキュメント

- [ライセンスファイル](LICENSE)

## 貢献

Issue とプルリクエストを歓迎します。リポジトリに CONTRIBUTING.md、SECURITY.md、または CODE_OF_CONDUCT.md がある場合は、それらに従ってください。

## ライセンス

このプロジェクトは Apache-2.0 ライセンスです。詳細は [LICENSE](LICENSE) を参照してください。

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

