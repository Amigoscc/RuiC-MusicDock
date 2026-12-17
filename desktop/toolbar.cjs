const {ipcRenderer} = require("electron");
window.addEventListener("DOMContentLoaded", () => {
  for (const btn of document.querySelectorAll("button")) btn.onclick = () => ipcRenderer.send("toolbar",btn.id);
  ipcRenderer.on("status",(_event,data) => {
    document.title = data.name + " · 音乐坞";
    document.querySelector("strong").textContent = data.name;
    document.querySelector("span").textContent = data.error || [data.host,data.tip].filter(Boolean).join("  ·  ");
    document.querySelector("#back").disabled = !data.canBack;
    document.querySelector("#import").hidden = !data.hasPlaylists;
    document.querySelector("#import").disabled = !data.canImport;
  });
});
