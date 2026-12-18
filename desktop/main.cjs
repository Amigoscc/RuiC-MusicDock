const {app, BrowserWindow, dialog, ipcMain, session, WebContentsView} = require("electron");
const {spawn} = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const {createInterface} = require("node:readline");
const {setTimeout: wait} = require("node:timers/promises");
const {platform, canNavigate, playlistUrl} = require("./platforms.cjs");

const {showScan} = require("./scan.cjs");
const windows = new Map();
const safe = {sandbox:true, contextIsolation:true, nodeIntegration:false, webSecurity:true};
let main, helper, origin, rootUrl, quitting = false;
if (process.platform === "win32") app.setAppUserModelId("com.ruic.musicdock");

function appIcon() {
  if (process.platform === "darwin") return undefined;
  const name = process.platform === "win32" ? "musicdock.ico" : "musicdock.png";
  const candidates = [app.isPackaged && path.join(process.resourcesPath,name),
    path.resolve(__dirname,"..","packaging",name)];
  return candidates.find(file => file && fs.existsSync(file));
}

async function startService() {
  const binary = process.platform === "win32" ? "musicdock-service.exe" : "musicdock-service";
  const helperDir = path.join(process.resourcesPath,"musicdock-service");
  const devBinary = path.join(__dirname,"..","native","target","release",process.platform === "win32" ? "musicdock.exe" : "musicdock");
  const command = app.isPackaged ? path.join(helperDir,binary) : (process.env.MUSICDOCK_RUST_BIN || devBinary);
  helper = spawn(command, ["--serve"], {
    cwd: app.isPackaged ? helperDir : path.resolve(__dirname,".."),
    windowsHide:true, stdio:["pipe","pipe","inherit"], env:{...process.env}
  });
  const url = await new Promise((resolve,reject) => {
    const timer = setTimeout(() => reject(new Error("本地服务启动超时")), 30000);
    helper.once("error", reject);
    helper.once("exit", code => {
      clearTimeout(timer);
      reject(new Error("本地服务已退出 " + code));
      if (main && !quitting) {
        dialog.showErrorBox("音乐坞", "本地服务已停止，请重新打开应用。");
        app.quit();
      }
    });
    createInterface({input:helper.stdout}).on("line", line => {
      const match = line.match(/^READY (http:\/\/\S+)$/);
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
  rootUrl = url.endsWith("/") ? url : url + "/";
  origin = new URL(rootUrl).origin;
  for (let i=0; i<100; i++) {
    try {
      const response = await fetch(rootUrl+"api/health", {
        redirect:"error", signal:AbortSignal.timeout(1500)
      });
      if (response.ok && (await response.json()).app_cn === "音乐坞") return;
    } catch {}
    if (helper.exitCode !== null) break;
    await wait(100);
  }
  throw new Error("本地音乐服务没有响应。");
}

function localSender(event) {
  return main && !main.isDestroyed() && event.sender === main.webContents &&
    event.senderFrame === main.webContents.mainFrame && new URL(event.senderFrame.url).origin === origin;
}
function profile(key) {
  platform(key);
  return session.fromPartition("persist:platform-" + key);
}

function openAccount(key) {
  const site = platform(key);
  if (windows.has(key)) {
    const existing = windows.get(key);
    existing.win.focus();
    existing.scan();
    return;
  }
  const partition = profile(key);
  partition.setPermissionRequestHandler((_wc,_perm,cb) => cb(false));
  partition.setPermissionCheckHandler(() => false);
  const win = new BrowserWindow({
    width:1100,height:770,minWidth:740,minHeight:520,backgroundColor:"#121723",
    title:site.name + " · 音乐坞",autoHideMenuBar:true,icon:appIcon(),
    webPreferences:{...safe,preload:path.join(__dirname,"toolbar.cjs")}
  });
  const view = new WebContentsView({webPreferences:{...safe,session:partition}});
  const contents = view.webContents;
  const children = new Set();
  let promptScan = true, scanning = false;
  function scan() {
    if (scanning || win.isDestroyed()) return;
    promptScan = true;
    contents.loadURL(site.url).catch(() => report("官网加载失败，请刷新重试"));
  }
  const entry = {win,contents,view,scan};
  windows.set(key,entry);
  function lockPage(wc) {
    const limit = (event, url) => { if (!canNavigate(key,url)) event.preventDefault(); };
    wc.on("will-navigate",limit);
    wc.on("will-redirect",limit);
    wc.setWindowOpenHandler(({url}) => {
      if (!canNavigate(key,url) && url !== "about:blank") return {action:"deny"};
      return {action:"allow",overrideBrowserWindowOptions:{
        parent:win,autoHideMenuBar:true,webPreferences:{...safe,session:partition}
      }};
    });
    wc.on("did-create-window", child => {
      children.add(child);
      child.once("closed", () => children.delete(child));
      lockPage(child.webContents);
    });
  }
  lockPage(contents);
  win.webContents.setWindowOpenHandler(() => ({action:"deny"}));
  win.webContents.on("will-navigate", e => e.preventDefault());
  const resize = () => {
    const [width,height] = win.getContentSize();
    view.setBounds({x:0,y:56,width,height:Math.max(1,height-56)});
  };
  win.contentView.addChildView(view);
  resize();
  win.on("resize",resize);
  win.once("closed", () => {
    windows.delete(key);
    for (const child of children) if (!child.isDestroyed()) child.destroy();
    if (!contents.isDestroyed()) contents.close();
  });
  function report(error = "") {
    if (win.isDestroyed() || contents.isDestroyed()) return;
    const url = contents.getURL() || site.url;
    win.webContents.send("status", {
      name:site.name,tip:key === "kuwo" ? "请阅读协议，再选微信或 QQ 扫码" :
        key === "qq" ? "请用手机 QQ 或微信扫码" : "请用" + site.name + " App 扫码",host:canNavigate(key,url) ? new URL(url).hostname : "",
      canBack:contents.navigationHistory.canGoBack(),canImport:!!playlistUrl(key,url),
      hasPlaylists:["netease","qq","kuwo"].includes(key),error
    });
  }
  contents.on("did-navigate",() => report());
  contents.on("did-navigate-in-page",() => report());
  contents.on("dom-ready",async () => {
    if (!promptScan || win.isDestroyed()) return;
    promptScan = false;
    scanning = true;
    try { await showScan(key,contents); }
    catch { /* The user may already be navigating to their own music. */ }
    finally { scanning = false; }
  });
  contents.on("did-finish-load",() => report());
  contents.on("did-fail-load", (_e,code,_desc,_url,top) => {
    if (top && code !== -3) report("官网加载失败，请刷新重试");
  });
  win.loadFile(path.join(__dirname,"toolbar.html")).then(() => {
    if (win.isDestroyed()) return;
    report();
    contents.loadURL(site.url).catch(() => report("官网加载失败，请刷新重试"));
  });
}

ipcMain.handle("file-tags",async (event,filename) => {
  if (!localSender(event) || !filename || !path.isAbsolute(filename)) return {};
  const res = await fetch(rootUrl+"desktop/file-tags", {
    method:"POST",body:filename,redirect:"error", signal:AbortSignal.timeout(5000)
  });
  return res.ok ? res.json() : {};
});
ipcMain.handle("open-account",(event,key) => {
  if (!localSender(event)) throw Error("非法窗口");
  openAccount(key);
});
ipcMain.handle("clear-account",async (event,key) => {
  if (!localSender(event)) throw Error("非法窗口");
  const store = profile(key);
  windows.get(key)?.win.destroy();
  await store.clearData();
  await store.clearCache();
});
ipcMain.on("toolbar", (event,action) => {
  for (const [key,{win,contents,scan}] of windows) {
    if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) continue;
    if (action === "back" && contents.navigationHistory.canGoBack()) contents.navigationHistory.goBack();
    if (action === "scan") scan();
    if (action === "reload") contents.reload();
    if (action === "home") contents.loadURL(platform(key).url).catch(() => {});
    if (action === "import") {
      const url = playlistUrl(key,contents.getURL());
      if (!url) return;
      main.webContents.send("playlist",url);
      win.close();
      main.focus();
    }
    if (action === "close") win.close();
  }
});

async function boot() {
  await startService();
  const local = session.fromPartition("persist:player");
  local.setPermissionRequestHandler((_wc,_perm,cb) => cb(false));
  local.webRequest.onHeadersReceived((details,cb) => {
    const headers = details.responseHeaders;
    if (details.resourceType === "mainFrame") {
      headers["Content-Security-Policy"] = ["default-src 'self'; img-src 'self' https: http: data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'self'"];
    }
    cb({responseHeaders:headers});
  });
  main = new BrowserWindow({
    width:1280,height:820,minWidth:800,minHeight:585,show:false,backgroundColor:"#080a0f",
    autoHideMenuBar:true,title:"音乐坞",icon:appIcon(),titleBarStyle:process.platform==="darwin"?"hiddenInset":"default",
    webPreferences:{...safe,session:local,preload:path.join(__dirname,"preload.cjs")}
  });
  main.webContents.on("will-navigate", (event,url) => {
    if (new URL(url).origin !== origin) event.preventDefault();
  });
  main.webContents.setWindowOpenHandler(() => ({action:"deny"}));
  main.once("ready-to-show",() => main.show());
  main.once("closed", () => app.quit());
  await main.loadURL(rootUrl);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (main?.isMinimized()) main.restore();
    main?.focus();
  });
  app.on("before-quit", () => {
    quitting = true;
    for (const {win} of windows.values()) win.destroy();
    helper?.stdin.end();
  });
  app.whenReady().then(boot).catch(error => {
    dialog.showErrorBox("音乐坞启动失败",error.message);
    app.quit();
  });
}
