# 语义工作台 Ontology Workbench · 0.7.0-dev.1

基于 [NVIDIA/auto-ontology](https://github.com/NVIDIA/auto-ontology)（Apache-2.0）的独立 Windows 桌面软件（Electron），内置本地 AI，开箱即用。不是 NVIDIA 官方产品。

## 下载安装（从 GitHub Releases）

1. 打开本仓库右侧的 **Releases**（或访问 `https://github.com/gatesenman/ontology-workbench/releases`），选择最新版本，例如 `v0.7.0-dev.1`。
2. 在 **Assets** 中下载其一：
   - `Ontology-Workbench-Dev-<版本>-win-x64.exe`：安装程序（推荐）。双击运行，可选择安装目录，会创建桌面快捷方式；卸载不会删除你的项目数据。
   - `Ontology-Workbench-Dev-<版本>-win-x64.zip`：解压即用版。完整解压后运行 `语义工作台 Ontology Workbench.exe`。
3. （可选）用 `SHA256SUMS.txt` 校验：PowerShell 中执行 `Get-FileHash .\文件名 -Algorithm SHA256`，与文件中的值比对。

说明：
- 安装包约 1.2 GB，已内置 Electron 运行时、SQLite、Qwen2.5-1.5B 本地模型和 CPU 推理引擎，无需另装 Node/Python/数据库/AI。在线模型仅在应用内预览并经你同意后才会使用。
- 安装包由 GitHub Actions（`.github/workflows/release.yml`）在 Windows 构建机上自动构建、测试和校验后发布，不是手动上传的本地包。
- 这是**未签名的开发测试版**：Windows 可能弹出 SmartScreen 提示（点“更多信息 → 仍要运行”）。尚未完成 Windows 实机安装/升级/卸载人工验收，不是正式企业发行版。

## 构建与发布（开发者）

- 推送到 `main` 或提交 PR：`CI` 工作流运行 `npm ci`、`npm run build`、`npm test`。
- 推送 `v*` 标签（如 `v0.7.0-dev.1`）：`Release` 工作流从官方源码（固定 SHA256）交叉编译 llama.cpp b12359 Windows CPU 引擎（通用 + AVX2），下载固定提交的 Qwen2.5-1.5B-Instruct Q4_K_M 并校验 SHA256，在 windows-latest 上用 electron-builder 生成 NSIS 安装程序与 ZIP，逐字节核对安装包/ZIP 载荷，生成 `SHA256SUMS.txt`，并创建 Release（`-dev` 等带连字符的标签标记为预发布）。
- 本地构建说明见 `BUILD-DESKTOP.zh-CN.md`。模型权重和推理引擎二进制不存放在本仓库中。

## 许可

Apache-2.0，见 `LICENSE` 与 `NOTICE`；上游归属与许可见 `resources/upstream-LICENSE.txt`、`resources/UPSTREAM-NOTICE.txt`、`resources/upstream-OPEN_SOURCE_NOTICE`；第三方与模型/引擎许可见 `resources/` 下各目录。

---

## 历史迭代说明

### 0.7.0-dev.1
首次启动入门向导、未保存草稿恢复、本地模型故障说明、详情面板与快捷键补齐、导入/导出文件名对 Windows 路径更稳妥。安装与 SmartScreen 说明见使用指南。仍为未签名开发测试版，不是正式企业发行。

连接真实 desktop 后端的视觉重构迭代，不是4362概念原型、不是新安装器。冻结包与0.5.0基线保留，不代表Windows/企业正式版通过。

### 本轮（0.5.2）
- 修复关系页「状态」竖向换行、项目全名展示、交付页底部与状态栏过近、关系证据改为全高右侧检查器、左栏中文拆字、审核/保存并入标题命令区、去掉与分段标签重复的「模型与生成」入口，以及仅改地址栏时界面不切换的问题。
- 这些是已核实的界面与导航修复，不是新的 Windows 安装器，也不表示视觉或 Windows 验收已经通过。

### 此前 0.5.1
- 四个主要流程、单一应用命令条；不再用七阶段和重复项目摘要挤占工作区。
- 中央只读字段列表，右侧唯一字段编辑器；术语整体信息/来源折叠。审核和保存固定在底部。
- 关系页只保留候选与证据双栏，没有第二个项目摘要检查器。
- 中性浅色/单一强调色、14或15px正文、32px控件、清楚的选中/焦点/禁用状态、本地Codicons字体。
- AI无差异的UI/后端双重保护，不递增修订或重置审核；运行中状态正确，筛选空态和映射成功/失败分开。

详见 `VISUAL-REFACTOR.zh-CN.md` 和 `user-guide/00-本次视觉迭代.txt`。

### 本机开发验收（不是最终用户安装步骤）
复用已有合法 `node_modules` 和 `local-bundle` 符号链接，未下载/安装/复制模型。源码小包不含这些依赖，不是安装即用发行包。

`npm run build` → `npm test`（串行，不能与清理dist的build并行）。
`npm run preview`：仅127.0.0.1:4380，独立`.preview-data-v10`，不读其他项目库。
Linux实际Electron验收：`XDG_CONFIG_HOME="$PWD/.electron-visual-v10" npm start`。从文件菜单导入明确标注的合成`.owproject`，不自动复制浏览器数据。未关闭sandbox。

真实模型脚本 `node scripts/assistance-real-e2e.mjs <新证据目录>`，会创建新合成SQLite与独立库，复用现有权重。不得把DOM、HTTP或Linux核心测试当作GUI/Windows保证。

### 仍保留的能力与边界
本地术语生成、真实字段释义辅助、确定性规则检查、业务对象/键/声明外键审核、只预览不执行的查询计划、YAML、完整备份/恢复、撤销与修订保护、模型设置、诊断/离线帮助都保留。

默认本地模型；在线必须主动配置并预览同意，无环境密钥读取或远端兜底。metadata-only不证明业务正确、唯一性或行完整性。语义找字段、完整上游domain/embedding/SQL/ReAct/Postgres/SSO/RBAC等仍不能冒称交付。Windows原生/签名/升级卸载/完整企业门槛未通过，验收账本不变更为100%。
