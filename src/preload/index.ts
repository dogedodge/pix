import { contextBridge, ipcRenderer } from "electron";
import type { PixBridge, PixEvent } from "../shared/types";

const pix: PixBridge = {
  getSnapshot: () => ipcRenderer.invoke("pix:getSnapshot"),
  openFolder: () => ipcRenderer.invoke("pix:openFolder"),
  addFolder: (folderPath) => ipcRenderer.invoke("pix:addFolder", folderPath),
  selectProject: (projectId) => ipcRenderer.invoke("pix:selectProject", projectId),
  newThread: () => ipcRenderer.invoke("pix:newThread"),
  openThread: (threadId) => ipcRenderer.invoke("pix:openThread", threadId),
  sendPrompt: (text, options) => ipcRenderer.invoke("pix:sendPrompt", text, options),
  abort: () => ipcRenderer.invoke("pix:abort"),
  setModel: (provider, modelId) => ipcRenderer.invoke("pix:setModel", provider, modelId),
  setThinkingLevel: (level) => ipcRenderer.invoke("pix:setThinkingLevel", level),
  setPermission: (mode) => ipcRenderer.invoke("pix:setPermission", mode),
  setRunMode: (mode) => ipcRenderer.invoke("pix:setRunMode", mode),
  setTheme: (theme) => ipcRenderer.invoke("pix:setTheme", theme),
  respondApproval: (id, decision) => ipcRenderer.invoke("pix:respondApproval", id, decision),
  refresh: () => ipcRenderer.invoke("pix:refresh"),
  refreshAccounts: () => ipcRenderer.invoke("pix:refreshAccounts"),
  startLogin: (providerId, authType, apiKey) => ipcRenderer.invoke("pix:startLogin", providerId, authType, apiKey),
  answerLogin: (value) => ipcRenderer.invoke("pix:answerLogin", value),
  cancelLogin: () => ipcRenderer.invoke("pix:cancelLogin"),
  logoutProvider: (providerId) => ipcRenderer.invoke("pix:logoutProvider", providerId),
  upsertCustomProvider: (form) => ipcRenderer.invoke("pix:upsertCustomProvider", form),
  removeCustomProvider: (providerId) => ipcRenderer.invoke("pix:removeCustomProvider", providerId),
  patchSetting: (scope, path, value) => ipcRenderer.invoke("pix:patchSetting", scope, path, value),
  writeConfigText: (kind, scope, text) => ipcRenderer.invoke("pix:writeConfigText", kind, scope, text),
  openExternal: (url) => ipcRenderer.invoke("pix:openExternal", url),
  onEvent: (listener) => {
    const wrapped = (_event: unknown, payload: PixEvent): void => listener(payload);
    ipcRenderer.on("pix:event", wrapped);
    return () => ipcRenderer.removeListener("pix:event", wrapped);
  },
};

contextBridge.exposeInMainWorld("pix", pix);
