const {contextBridge,ipcRenderer,webUtils} = require("electron");
contextBridge.exposeInMainWorld("musicDock",{
  tags:file => ipcRenderer.invoke("file-tags", webUtils.getPathForFile(file)),
  mac:process.platform === "darwin",
  open:key => ipcRenderer.invoke("open-account",key),
  clear:key => ipcRenderer.invoke("clear-account",key),
  onPlaylist:fn => ipcRenderer.on("playlist",(_e,url) => fn(url))
});
