# 第 8 轮：导入路径与导出文件名

## 问题
`.owproject` 判断要求文件名中不能出现 `\`。若调用方传入 Windows 全路径，备份会被误当成不支持的格式。导出文件名只用项目 ID，且下载过滤器未拒绝 Windows 保留设备名。

## 改动
- 导入先取 basename，再识别 `.owproject` 或交给原导入逻辑。
- `safeDownloadName` 去掉 `<>:"/\|?*`、尾部点/空格和保留设备名，用于 YAML 导出和项目备份。
- `downloadFormat` 同步拒绝非法名和 `aux` 这类保留名。

## 验证
- 用 `D:\Users\Admin\Desktop\<备份名>` 导入可恢复为新项目。
- 项目名 `CON:测试/项目` 导出为 `CON_测试_项目.yaml`，且可被 downloadFormat 接受。
