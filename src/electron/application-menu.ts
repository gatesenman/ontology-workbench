import type { MenuItemConstructorOptions } from "electron";
import type { DesktopAction } from "../core/desktop-actions.js";

export function applicationMenu(send: (action: DesktopAction) => void): MenuItemConstructorOptions[] {
  const command = (label: string, action: DesktopAction, accelerator?: string): MenuItemConstructorOptions => ({
    label, accelerator, click: () => send(action),
  });
  return [
    { label: "文件(&F)", submenu: [
      command("新建项目", "new", "CmdOrCtrl+N"),
      command("导入 / 恢复项目…", "import", "CmdOrCtrl+O"),
      command("项目列表", "projects", "CmdOrCtrl+Shift+P"),
      { type: "separator" },
      command("保存修改", "save", "CmdOrCtrl+S"),
      command("导出本体 YAML…", "export", "CmdOrCtrl+Shift+E"),
      command("完整项目备份…", "backup", "CmdOrCtrl+Shift+S"),
      { type: "separator" },
      command("关闭当前项目", "close"),
      { type: "separator" }, { role: "quit", label: "退出" },
    ] },
    { label: "编辑(&E)", submenu: [
      { role: "undo", label: "撤销" }, { role: "redo", label: "重做" },
      { type: "separator" }, { role: "cut", label: "剪切" }, { role: "copy", label: "复制" },
      { role: "paste", label: "粘贴" }, { role: "selectAll", label: "全选" },
      { type: "separator" }, command("查找字段", "search", "CmdOrCtrl+F"),
    ] },
    { label: "视图(&V)", submenu: [
      command("项目与数据源", "catalog", "CmdOrCtrl+1"),
      command("术语与字段", "terms", "CmdOrCtrl+2"),
      command("业务对象与标识键", "advanced", "CmdOrCtrl+3"),
      command("关系审核", "relations", "CmdOrCtrl+4"),
      command("导出交付", "delivery", "CmdOrCtrl+5"),
      { type: "separator" }, command("显示 / 收起属性检查器", "inspector", "CmdOrCtrl+I"),
      { role: "resetZoom", label: "实际大小" }, { role: "zoomIn", label: "放大" },
      { role: "zoomOut", label: "缩小" }, { role: "togglefullscreen", label: "全屏" },
    ] },
    { label: "帮助(&H)", submenu: [
      command("系统诊断", "diagnostics"),
      command("最近操作与故障", "activity"),
      command("使用指南与关于", "about", "F1"),
    ] },
  ];
}
