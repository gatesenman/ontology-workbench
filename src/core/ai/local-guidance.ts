/** User-facing next steps for the bundled local engine. Never claims a repair will be automatic. */
export function localEngineGuidance(errorCode: string | undefined): string | undefined {
  const hints: Record<string, string> = {
    LOCAL_MISSING:
      "安装可能不完整。请从本仓库 GitHub Releases 重新下载完整安装包安装，不要只复制单个 exe。",
    LOCAL_CORRUPT:
      "模型或引擎校验失败。请卸载后重装完整安装包；不要使用不完整的拷贝。",
    LOCAL_PLATFORM:
      "当前系统没有对应的随包引擎。本安装包仅支持 64 位 Windows（以及本机 Linux 开发构建）。",
    LOCAL_START_TIMEOUT:
      "启动超时。首次加载可能需要几十秒，请关闭占用内存的程序后点击“重新检查模型”。",
    LOCAL_START_FAILED:
      "引擎无法启动。请检查杀毒软件是否拦截 llama-server.exe，以及本机是否为 64 位 CPU。",
    LOCAL_EXITED:
      "引擎意外退出。可点击“重新检查模型”再试；若反复失败，请查看“最近操作与故障”。",
    LOCAL_CPU_PROBE:
      "无法检测 CPU 指令集，已停止以免选用不兼容的引擎。请改用完整安装包中的通用引擎重装。",
    LOCAL_CONTEXT:
      "轻量本地模型只依据表字段元数据，不能填写业务背景。请留空后再预览，或主动改用在线模型。",
    LOCAL_LIMIT:
      "请减少本批表或字段数量后重新预览。轻量模型每次最多 4 张表、共 64 个字段。",
  };
  return errorCode ? hints[errorCode] : undefined;
}

export function startingGuidance(elapsedMs: number): string {
  const seconds = Math.max(1, Math.round(elapsedMs / 1000));
  return `正在启动内置模型（已等待 ${seconds} 秒）。首次加载可能需要 30–90 秒，请不要关闭窗口。`;
}
