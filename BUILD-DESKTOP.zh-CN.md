# 0.6.0-dev.1 桌面候选构建说明

这是独立 Electron 桌面软件，不是浏览器预览交付。仍是未签名测试版；未完成 Windows 原生安装、升级、卸载及在线模型验收，不能称正式企业发行。

## 用户拿什么

- `release-v11/Ontology-Workbench-Dev-0.6.0-dev.1-win-x64.exe`：NSIS 安装器（可选目录、创建快捷方式，卸载不删除项目数据）。
- 同名 `.zip`：解压即用目录包；解压全部内容后运行 `语义工作台 Ontology Workbench.exe`。不是单文件 portable EXE；不承诺项目数据跟随 U 盘移动。
- `release-v11/win-unpacked/`：未压缩 Windows 程序目录，与安装器/ZIP 的应用文件逐字节核对。
- `release-v11/linux-unpacked/ontology-workbench-desktop`：Linux 可运行程序，供本机 Electron GUI 走查，不是 Windows 原生验收。

两种 Windows 交付均含 Electron、Node 运行时、SQLite WASM、Qwen2.5-1.5B Q4_K_M 模型和通用/AVX2 Windows 推理引擎。用户无需自行安装 Node/Python/Docker/数据库/独立 AI。模型能力有限，生成后仍须人工审核。在线模型仍需应用内预览和明确同意。

## 现有 checkout 可复现命令（构建人员）

工作目录：`/workspace/auto-ontology-desktop-asd/desktop-app-visual-v2`。

```sh
npm run build
npm test
npx electron-builder --linux --x64 --dir
WINEPREFIX=/workspace/auto-ontology-desktop-asd/desktop-app-next/.wine-build-v8 \
  WINEARCH=win64 npx electron-builder --win nsis zip --x64
node scripts/verify-desktop-package.mjs release-v11/win-unpacked
node scripts/verify-desktop-package.mjs release-v11/linux-unpacked
python3 scripts/verify-installer-v11.py
node scripts/desktop-launch-smoke.mjs
ELECTRON_RUN_AS_NODE=1 release-v11/linux-unpacked/ontology-workbench-desktop \
  scripts/packaged-mapping-e2e.cjs release-v11/linux-unpacked \
  ../evidence/desktop-product-v11/real-local-ai
```

在新输出目录构建。`afterPack` 使用硬链接放置只读 GGUF 缓存，**不要编辑输出目录内的权重文件**（它与本地缓存共享 inode）。不要重复在同一已存在输出目录调用 afterPack：使用全新的输出目录，或先得到明确授权再清理/替换旧产物。本轮没有删除旧发布。

### 离线构建缓存

- 工程 `node_modules` 引用 `../desktop-app-next/node_modules`，完整锁文件在源码中。
- `local-bundle` 引用 `../desktop-app/local-bundle`；源码压缩包不重复纳入 1.1GB 模型。
- 模型/引擎确切大小和 SHA256：`resources/local-model/manifest.json`；GGUF SHA256 `6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e`。
- Electron 45.4.1 Linux/Windows ZIP 缓存在 `/home/box/.cache/electron/`；NSIS/7zip 缓存在 `/home/box/.cache/electron-builder/`。
- 本轮默认 Wine 前缀缺 kernel32 首次失败，复用已有正常 `.wine-build-v8` 后成功；Wine 仅用于构建，不是用户依赖。
- 从源码压缩包在新机器复建，需要 `npm ci` 及按 manifest 配置模型/引擎缓存、正常的 Wine/NSIS/Electron 构建依赖。这是开发者构建前提，用户运行安装包不需要它们。本轮无多 GB 下载。

## 真正 Electron GUI 走查启动（给审核者）

请在桌面终端以普通用户启动，无需浏览器或预览服务器：

```sh
XDG_CONFIG_HOME=/tmp/ontology-v11-gui-check \
  /workspace/auto-ontology-desktop-asd/desktop-app-visual-v2/release-v11/linux-unpacked/ontology-workbench-desktop
```

正常环境保留 sandbox。受限 box 若 Chromium sandbox 不可用，可仅在受控测试会话加 `--no-sandbox`，必须记录此限制，不作为发行配置。预期：独立系统窗口与原生 文件/编辑/视图/帮助 菜单、紧凑工具条、项目树、主编辑区、属性栏、状态栏。Ctrl+N/O/S、Ctrl+Shift+E/S、Ctrl+1…5、Ctrl+I、F1；菜单与页面共用同一业务操作。退出后窗口大小/最大化状态可恢复，移除显示器也不会丢到屏外。

检查：1280/1440/1920/1024 中文短语不断词、详情不挡标题命令、短版本可见；原生菜单操作、导入/另存为、未保存离开确认、编辑撤销/复制粘贴；本地 AI 预览→同意→草稿→人工审核→关系→导出备份。不要使用或覆盖旧验收项目。Linux GUI 走查不能替代 Windows 实机安装/卸载/升级/快捷方式/SmartScreen 与 CPU 兼容验证。
