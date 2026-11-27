# 第 10 轮：安装、卸载与首次启动说明（文档与配置核对）

## 问题
README 已说明未签名和 SmartScreen，但使用指南里缺少首次启动、卸载后数据残留路径、以及必须从 Releases 下载完整包的说明。自动化测试也没有锁住这些承诺。

## 改动
- `user-guide/02-常见问题.txt` 增加首次启动、SmartScreen、当前用户安装、卸载不删项目、`%APPDATA%\语义工作台 Ontology Workbench` 残留、无自动更新等说明。
- `04-更新说明.txt` 记录 0.7.0-dev.1 变更。
- 保持 NSIS `deleteAppDataOnUninstall: false`、`createDesktopShortcut: true`。
- 本轮不能、也没有在真实 Windows 上执行安装/升级/卸载。

## 验证
- `native-shell` 读取 README 与常见问题，断言包含 GitHub Actions、SmartScreen、APPDATA、卸载不删项目数据，以及上述 NSIS 配置。
