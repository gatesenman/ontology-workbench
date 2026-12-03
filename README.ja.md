# ontology-workbench

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · **日本語** · [한국어](README.ko.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Português](README.pt.md) · [Русский](README.ru.md)

語義工作台 Ontology Workbench — NVIDIA/auto-ontology に基づくデスクトップアプリ

**最新リリース:** [v0.7.0-dev.1](https://github.com/gatesenman/ontology-workbench/releases/tag/v0.7.0-dev.1) (プレリリース)

語義工作台 Ontology Workbench — NVIDIA/auto-ontology に基づくデスクトップアプリ

## スクリーンショット

このリポジトリには、まだ実際の製品スクリーンショットが含まれておらず、本ドキュメント作成時に公式の UI キャプチャも取得できませんでした。この節はプレースホルダーです。実在する画面があれば追記してください。アイコン、バッジ、生成したモックを製品スクリーンショットとして扱わないでください。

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
