import { createRequire } from 'module';
import { applicationMenu } from "./application-menu.js";
import { restoreWindowState } from "./window-state.js";
import { readFileSync, writeFileSync, renameSync } from "node:fs";
import {downloadFormat} from "./download-format.js";
import {
  app,
  Menu,
  screen,
  BrowserWindow,
  ipcMain,
  protocol,
  session,
  dialog,
  safeStorage,
} from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promises as fs } from "node:fs";
import { createRuntime } from "../core/bootstrap.js";

let runtime: Awaited<ReturnType<typeof createRuntime>> | undefined;
const here = path.dirname(fileURLToPath(import.meta.url));
protocol.registerSchemesAsPrivileged([
  {
    scheme: "workbench",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
let window: BrowserWindow | null = null;
app.on("second-instance", () => {
  if (window?.isMinimized()) window.restore();
  window?.focus();
});
app.on("before-quit", () => {
  void runtime?.shutdown();
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
if (gotLock)
  void app
    .whenReady()
    .then(async () => {
      const staticRoot = path.resolve(here, "../..", "dist-v10");
      protocol.handle("workbench", async (request) => {
        const url = new URL(request.url);
        if (url.host !== "app" || request.method !== "GET")
          return new Response(null, { status: 403 });
        let decoded: string;
        try {
          decoded = decodeURIComponent(url.pathname);
        } catch {
          return new Response(null, { status: 400 });
        }
        const target = path.resolve(
          staticRoot,
          `.${decoded === "/" ? "/index.html" : decoded}`,
        );
        if (!target.startsWith(staticRoot + path.sep))
          return new Response(null, { status: 403 });
        try {
          const mime: Record<string, string> = {
            ".html": "text/html; charset=utf-8",
            ".js": "text/javascript; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".png": "image/png",
            ".ico": "image/vnd.microsoft.icon",
            ".ttf": "font/ttf",
          };
          const contentType = mime[path.extname(target)];
          if (!contentType) return new Response(null, { status: 404 });
          return new Response(new Uint8Array(await fs.readFile(target)), {
            headers: {
              "Content-Type": contentType,
              "X-Content-Type-Options": "nosniff",
            },
          });
        } catch {
          return new Response(null, { status: 404 });
        }
      });
      const protector = {
        available: () =>
          safeStorage.isEncryptionAvailable() &&
          (process.platform !== "linux" ||
            safeStorage.getSelectedStorageBackend() !== "basic_text"),
        encrypt: (text: string) => safeStorage.encryptString(text),
        decrypt: (buffer: Buffer) => safeStorage.decryptString(buffer),
      };
      runtime = await createRuntime(app.getPath("userData"), {
        version: app.getVersion(),
        protector,
        localBundleDirectory: app.isPackaged ? path.join(process.resourcesPath,"local-inference") : path.resolve(here,"../..","local-bundle/packaged"),
      });
      const service = runtime.service;
      ipcMain.handle("workbench:execute", async (event, input: unknown) => {
        if (
          !window ||
          event.sender !== window.webContents ||
          event.senderFrame !== window.webContents.mainFrame ||
          !event.senderFrame.url.startsWith("workbench://app/")
        )
          return { ok: false, code: "FORBIDDEN", message: "未授权的调用。" };
        return service.execute(input);
      });
      session.defaultSession.setPermissionRequestHandler(
        (_webContents, _permission, callback) => callback(false),
      );
      session.defaultSession.setPermissionCheckHandler(() => false);
      // Renderer never talks to providers: validated, consented requests use the Node main-process adapter.
      session.defaultSession.webRequest.onBeforeRequest((details, callback) =>
        callback({
          cancel:
            !details.url.startsWith("workbench://app/") &&
            !details.url.startsWith("devtools://") &&
            !details.url.startsWith("blob:workbench://app/"),
        }),
      );
      session.defaultSession.on("will-download", (event, item, contents) => {
        if (
          !window ||
          contents !== window.webContents ||
          !item.getURL().startsWith("blob:workbench://app/")
        ) {
          event.preventDefault();
          return;
        }
        const filename = path.basename(item.getFilename());
        const format=downloadFormat(filename);
        if (!format) {
          event.preventDefault();
          return;
        }
        item.setSaveDialogOptions({
          title: "保存到本机",
          defaultPath: path.join(app.getPath("documents"), filename),
          filters: [format],
        });
        item.once("done", (_event, state) => {
          if (state === "interrupted")
            dialog.showErrorBox(
              "导出未完成",
              "本机文件未能完整保存。请检查目标目录权限和磁盘空间，再重新导出。取消另存为不会保存文件。",
            );
        });
      });
      const statePath = path.join(app.getPath("userData"), "window-state.json");
      const createWindow = async () => {
        let saved: unknown;
        try { saved = JSON.parse(readFileSync(statePath, "utf8")); } catch { saved = undefined; }
        const state = restoreWindowState(saved, screen.getAllDisplays().map((display) => display.workArea));
        window = new BrowserWindow({
          width: state?.width ?? 1440,
          height: state?.height ?? 900,
          ...(state ? { x: state.x, y: state.y } : {}),
          show: false,
          minWidth: 1000,
          minHeight: 700,
          title: "语义工作台 Ontology Workbench",
          backgroundColor: "#f5f7fb",
          webPreferences: {
            preload: path.join(here, "preload.cjs"),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            webSecurity: true,
          },
        });
        Menu.setApplicationMenu(Menu.buildFromTemplate(applicationMenu((action) => {
          if (window && !window.isDestroyed()) window.webContents.send("workbench:desktop-action", action);
        })));
        window.once("ready-to-show", () => {
          if (state?.maximized) window?.maximize();
          window?.show();
        });
        window.on("close", () => {
          if (!window) return;
          try {
            const bounds = window.getNormalBounds();
            writeFileSync(statePath + ".tmp", JSON.stringify({ ...bounds, maximized: window.isMaximized() }));
            renameSync(statePath + ".tmp", statePath);
          } catch { /* Unwritable preferences must not trap the user in the app. */ }
        });
        window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
        window.webContents.on("will-prevent-unload", (event) => {
          const choice = dialog.showMessageBoxSync({
            type: "warning",
            buttons: ["保留编辑", "放弃并关闭"],
            defaultId: 0,
            cancelId: 0,
            message: "还有未保存的编辑。",
            detail: "关闭窗口会丢失这些编辑。",
          });
          if (choice === 1) event.preventDefault();
        });
        window.webContents.on("will-navigate", (event) =>
          event.preventDefault(),
        );
        window.on("closed", () => {
          window = null;
        });
        await window.loadURL("workbench://app/");
      };
      await createWindow();
      app.on("activate", () => {
        if (!window) void createWindow();
      });
    })
    .catch(() => {
      dialog.showErrorBox(
        "启动失败",
        "无法启动本地工作台。请检查应用数据目录权限。",
      );
      app.quit();
    });

/* gatesenman: version-check + online-update + copyright */
try {
  const __gsuRequire = createRequire(import.meta.url);
  const __gsu = __gsuRequire("./gatesenmanUpdateBridge.cjs");
  const __electron = __gsuRequire('electron');
  const __pkg = __gsuRequire("../../package.json");
  __gsu.registerGatesenmanUpdates({
    app: __electron.app,
    Menu: __electron.Menu,
    dialog: __electron.dialog,
    shell: __electron.shell,
    ipcMain: __electron.ipcMain,
    owner: 'gatesenman',
    repo: "ontology-workbench",
    productName: __pkg.productName || __pkg.name || "ontology-workbench",
  });
} catch (e) {
  console.warn('[gatesenman-update] bridge failed', e);
}

