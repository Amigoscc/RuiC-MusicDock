// Build on the target OS. Packaging includes the Electron shell and its Rust backend.
const {execFileSync} = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const win = process.platform === "win32";
const mac = process.platform === "darwin";
const arch = process.arch;
const cargo = process.env.CARGO || "cargo";
const out = path.join(root,"dist","desktop");
const version = require("./package.json").version;
const platformLabel = win ? "Windows" : mac ? "macOS" : "Linux";

function run(command, args, options = {}) {
  execFileSync(command, args, {cwd:root, stdio:"inherit", ...options});
}

function cachedElectronZip(version) {
  // Reuse the archive downloaded by electron's own install script when GitHub is slow.
  const filename = `electron-v${version}-${process.platform}-${arch}.zip`;
  const roots = [
    process.env.ELECTRON_CACHE,
    win && process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA,"electron","Cache"),
    !win && !mac && process.env.HOME && path.join(process.env.HOME,".cache","electron"),
    mac && process.env.HOME && path.join(process.env.HOME,"Library","Caches","electron")
  ].filter(Boolean);
  for (const dir of roots) {
    if (!fs.existsSync(dir)) continue;
    const direct = path.join(dir,filename);
    if (fs.existsSync(direct)) return direct;
    for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
      if (!entry.isDirectory()) continue;
      const candidate = path.join(dir,entry.name,filename);
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function archive(target) {
  // Windows 10+ ships bsdtar (tar.exe) and Linux has GNU tar. Both can build archives
  // without pulling in extra npm dependencies. macOS keeps its existing build_macos.sh flow.
  if (mac) return null;
  const stageRoot = path.join(root,"build","package");
  const folder = `MusicDock-${version}-${platformLabel}-${arch}`;
  const stage = path.join(stageRoot,folder);
  fs.rmSync(stageRoot,{recursive:true,force:true});
  fs.mkdirSync(stage,{recursive:true});
  fs.cpSync(target,path.join(stage,"MusicDock"),{recursive:true});
  let extension;
  if (win) {
    extension = "zip";
  } else {
    extension = "tar.gz";
    for (const file of ["install.sh","uninstall.sh","musicdock.desktop"]) {
      fs.copyFileSync(path.join(root,"packaging","linux",file),path.join(stage,file));
    }
    fs.copyFileSync(path.join(root,"packaging","musicdock.png"),path.join(stage,"musicdock.png"));
    fs.chmodSync(path.join(stage,"install.sh"),0o755);
    fs.chmodSync(path.join(stage,"uninstall.sh"),0o755);
    for (const file of ["MusicDock","chrome-sandbox","chrome_crashpad_handler","resources/musicdock-service/musicdock-service"]) {
      const candidate = path.join(stage,"MusicDock",file);
      if (fs.existsSync(candidate)) fs.chmodSync(candidate,0o755);
    }
  }
  const archivePath = path.join(root,"dist",`${folder}${win ? "-portable" : ""}.${extension}`);
  fs.rmSync(archivePath,{force:true});
  if (win) run("tar.exe",["-a","-c","-f",archivePath,"-C",stageRoot,folder]);
  else run("tar",["-czf",archivePath,"-C",stageRoot,folder]);
  return archivePath;
}

async function build() {
  const {packager} = await import("@electron/packager");
  fs.mkdirSync(path.join(root,"build"),{recursive:true});
  run(cargo, ["build","--manifest-path",path.join(root,"native","Cargo.toml"),"--release","--locked"]);

  const targetDir = process.env.CARGO_TARGET_DIR
    ? path.resolve(process.env.CARGO_TARGET_DIR)
    : path.join(root,"native","target");
  const helperName = win ? "musicdock-service.exe" : "musicdock-service";
  const helperDir = path.join(root,"build","helper","musicdock-service");
  fs.rmSync(helperDir,{recursive:true,force:true});
  fs.mkdirSync(helperDir,{recursive:true});
  const builtBinary = path.join(targetDir,"release",win ? "musicdock.exe" : "musicdock");
  if (!fs.existsSync(builtBinary)) throw new Error(`Rust 构建产物不存在：${builtBinary}`);
  fs.copyFileSync(builtBinary,path.join(helperDir,helperName));
  fs.cpSync(path.join(root,"web"),path.join(helperDir,"web"),{recursive:true});
  fs.copyFileSync(path.join(root,"LICENSE"),path.join(helperDir,"LICENSE"));

  const extraResource = [helperDir];
  const icon = path.join(root,"packaging",win?"musicdock.ico":"musicdock.icns");
  for (const file of ["musicdock.ico","musicdock.png"]) {
    const candidate = path.join(root,"packaging",file);
    if (fs.existsSync(candidate)) extraResource.push(candidate);
  }
  const electronVersion = require("./package.json").devDependencies.electron;
  const cachedZip = process.env.ELECTRON_ZIP_DIR ? null : cachedElectronZip(electronVersion);
  if (cachedZip) console.log("Electron cache", cachedZip);
  const [target] = await packager({
    dir:__dirname, name:"MusicDock", out, overwrite:true, asar:true,
    platform:process.platform, arch,
    icon:win || mac ? icon : undefined,
    appBundleId:"com.ruic.musicdock", appCategoryType:"public.app-category.music",
    electronVersion,
    electronZipDir:process.env.ELECTRON_ZIP_DIR || (cachedZip ? path.dirname(cachedZip) : undefined),
    extraResource,
    ignore:[/^\/test($|\/)/,/^\/__pycache__/,/^\/service.py$/,/^\/build.cjs$/,/^\/package-lock.json$/]
  });
  if(mac) {
    const bundle = path.join(target,"MusicDock.app");
    run("codesign",["--force","--deep","--sign","-",bundle]);
    run("codesign",["--verify","--deep","--strict",bundle]);
  } else {
    const result = archive(target);
    if (result) console.log("Archive", result);
  }
  console.log("MusicDock", target);
}
build().catch(error => {console.error(error); process.exitCode = 1;});
