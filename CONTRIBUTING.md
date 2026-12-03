# Contributing to ontology-workbench / 贡献指南

Thank you for your interest in contributing to `ontology-workbench`. / 感谢你愿意参与 `ontology-workbench`。



## Issues

- Search existing issues before opening a new one.
- Use the bug or feature templates when they are available (`.github/ISSUE_TEMPLATE/`).
- Include the OS, app or package version, and steps to reproduce.
- Do not include secrets, tokens, or personal data.

- 开新 Issue 前请先搜索是否已有同类问题。
- 若仓库提供了缺陷或功能模板（`.github/ISSUE_TEMPLATE/`），请使用模板。
- 请写明操作系统、应用或包版本，以及复现步骤。
- 不要在 Issue 中粘贴密钥、令牌或个人数据。

## Pull Requests

- Keep changes focused and describe what you changed and why.
- Run the project’s existing tests, typecheck, or build commands when they are documented in the README.
- Do not commit secrets, `.env` files with real values, `node_modules`, build output, or logs.

- 请保持改动范围集中，并说明改了什么、为什么改。
- 若 README 中已有测试、类型检查或构建命令，请在提交前运行。
- 不要提交密钥、含真实配置的 `.env`、`node_modules`、构建产物或日志。

## Local development / 本地开发

Follow the commands and prerequisites documented in this repository’s README (and `package.json` / other manifest files when present). Do not invent a toolchain that is not written down in the repo.

请以本仓库 README（以及已有的 `package.json` 等清单文件）中写明的命令与前置条件为准，不要臆造仓库未记录的工具链。

### Documented install / build / run steps / README 中已写明的安装、构建或运行步骤

1. Open **Releases** on the right of this repository (or go to `https://github.com/gatesenman/ontology-workbench/releases`) and pick the latest version, for example `v0.7.0-dev.1`.
2. In **Assets**, download one of:
   - `Ontology-Workbench-Dev-<version>-win-x64.exe`: the installer (recommended). Double-click to run, choose an install directory, and a desktop shortcut is created. Uninstalling does not delete your project data.
   - `Ontology-Workbench-Dev-<version>-win-x64.zip`: a zip you unpack and run. After a full extract, run `语义工作台 Ontology Workbench.exe`.
3. (Optional) Verify with `SHA256SUMS.txt`: in PowerShell run `Get-FileHash .\filename -Algorithm SHA256` and compare it with the value in the file.

Notes:
- The installer is about 1.2 GB and already bundles the Electron runtime, SQLite, the Qwen2.5-1.5B local model, and a CPU inference engine. You do not need to install Node, Python, a database, or an AI stack separately. Online models are used only after an in-app preview and your consent.
- The installer is built, tested, and checked automatically by GitHub Actions (`.github/workflows/release.yml`) on a Windows runner, not a manually uploaded local package.
- This is an **unsigned development test build**: Windows may show a SmartScreen prompt (click “More info → Run anyway”). Hands-on Windows install / upgrade / uninstall acceptance is not finished, and this is not a formal enterprise release.

Do not commit secrets, `.env` files with real values, API keys, `node_modules`, build output (`dist/`, `target/`, etc.), or logs.

不要提交密钥、含真实配置的 `.env`、API 密钥、`node_modules`、构建产物（如 `dist/`、`target/`）或日志。

## Security / 安全

Do not report vulnerabilities in public issues. Follow [SECURITY.md](SECURITY.md) and use GitHub Security Advisories.

请勿在公开 Issue 中报告安全漏洞，请遵循 [SECURITY.md](SECURITY.md)，并通过 GitHub Security Advisories 私下报告。

## Code of Conduct / 行为准则

Please follow [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

参与本项目时请遵守 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。

## License / 许可

By contributing, you agree that your contributions will be licensed under Apache License 2.0. See [LICENSE](LICENSE).

提交即表示你同意将贡献按 Apache License 2.0 授权，详见 [LICENSE](LICENSE)。
