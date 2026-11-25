const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld(
  "ontology",
  Object.freeze({
    mode: "desktop",
    onDesktopAction: (listener: (action: unknown) => void) => {
      const receive = (_event: unknown, action: unknown) => listener(action);
      ipcRenderer.on("workbench:desktop-action", receive);
      return () => ipcRenderer.removeListener("workbench:desktop-action", receive);
    },
    execute: (command: unknown) =>
      ipcRenderer.invoke("workbench:execute", command),
  }),
);
