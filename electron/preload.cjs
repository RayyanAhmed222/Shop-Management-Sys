const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  appName: "Shop Management System",
  electronVersion: process.versions.electron,
  platform: process.platform,
});