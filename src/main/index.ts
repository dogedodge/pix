import { existsSync } from "node:fs";
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from "electron";
import { join } from "node:path";
import { PixApp } from "./pix-app";
import { loadState, saveState, storePath } from "./store";

function preloadPath(): string {
  const mjs = join(__dirname, "../preload/index.mjs");
  const js = join(__dirname, "../preload/index.js");
  return existsSync(mjs) ? mjs : js;
}

let pix: PixApp | null = null;

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 720,
    title: "pix",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#0d0d0d" : "#fafbfb",
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void win.loadFile(join(__dirname, "../renderer/index.html"));
  }
  return win;
}

app.whenReady().then(async () => {
  const persistFile = storePath(app.getPath("userData"));
  pix = new PixApp({
    persist: loadState(persistFile),
    save: (state) => saveState(persistFile, state),
    pickFolder: async () => {
      const result = await dialog.showOpenDialog({
        title: "Open project folder",
        properties: ["openDirectory", "createDirectory"],
      });
      return result.canceled ? undefined : result.filePaths[0];
    },
    systemTheme: () => (nativeTheme.shouldUseDarkColors ? "dark" : "light"),
    defaultFolder: process.cwd(),
    forceDemo: process.env.PIX_DEMO === "1",
    openExternal: async (url) => {
      if (url.startsWith("https://") || url.startsWith("http://")) await shell.openExternal(url);
    },
  });
  await pix.boot();

  nativeTheme.on("updated", () => {
    if (pix) emitToRenderer({ type: "snapshot", snapshot: pix.snapshot() });
  });

  pix.subscribe((event) => emitToRenderer(event));

  ipcMain.handle("pix:getSnapshot", () => pix?.snapshot());
  ipcMain.handle("pix:openFolder", () => pix?.openFolder() ?? null);
  ipcMain.handle("pix:addFolder", (_event, folderPath: string) => pix?.addFolder(folderPath));
  ipcMain.handle("pix:selectProject", (_event, projectId: string) => pix?.selectProject(projectId));
  ipcMain.handle("pix:newThread", () => pix?.newThread());
  ipcMain.handle("pix:openThread", (_event, threadId: string) => pix?.openThread(threadId));
  ipcMain.handle("pix:sendPrompt", (_event, text: string, options?: { streamingBehavior?: "steer" | "followUp" }) =>
    pix?.sendPrompt(text, options),
  );
  ipcMain.handle("pix:abort", () => pix?.abort());
  ipcMain.handle("pix:setModel", (_event, provider: string, modelId: string) => pix?.setModel(provider, modelId));
  ipcMain.handle("pix:setThinkingLevel", (_event, level: string) => pix?.setThinkingLevel(level as never));
  ipcMain.handle("pix:setPermission", (_event, mode: string) => pix?.setPermission(mode as never));
  ipcMain.handle("pix:setRunMode", (_event, mode: string) => pix?.setRunMode(mode as never));
  ipcMain.handle("pix:setTheme", (_event, theme: string) => pix?.setTheme(theme as never));
  ipcMain.handle("pix:respondApproval", (_event, id: string, decision: "allow" | "deny") =>
    pix?.respondApproval(id, decision),
  );
  ipcMain.handle("pix:refresh", () => pix?.refresh());
  ipcMain.handle("pix:refreshAccounts", () => pix?.refreshAccounts());
  ipcMain.handle("pix:startLogin", (_event, providerId: string, authType: string, apiKey?: string) =>
    pix?.startLogin(providerId, authType as "api_key" | "oauth", apiKey),
  );
  ipcMain.handle("pix:answerLogin", (_event, value: string) => pix?.answerLogin(value));
  ipcMain.handle("pix:cancelLogin", () => pix?.cancelLogin());
  ipcMain.handle("pix:logoutProvider", (_event, providerId: string) => pix?.logoutProvider(providerId));
  ipcMain.handle("pix:upsertCustomProvider", (_event, form) => pix?.upsertCustomProvider(form));
  ipcMain.handle("pix:removeCustomProvider", (_event, providerId: string) => pix?.removeCustomProvider(providerId));
  ipcMain.handle("pix:patchSetting", (_event, scope: string, path: string, value: unknown) =>
    pix?.patchSetting(scope as "user" | "project", path, value),
  );
  ipcMain.handle("pix:writeConfigText", (_event, kind: string, scope: string, text: string) =>
    pix?.writeConfigText(kind as never, scope as "user" | "project", text),
  );
  ipcMain.handle("pix:openExternal", (_event, url: string) => {
    if (url.startsWith("https://") || url.startsWith("http://")) return shell.openExternal(url);
    return undefined;
  });

  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  void pix?.dispose();
});

function emitToRenderer(event: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send("pix:event", event);
  }
}
