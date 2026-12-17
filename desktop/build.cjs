// Build on the target OS. Packaging includes both the player and its own Python helper.
const {execFileSync} = require("node:child_process");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const win = process.platform === "win32";
const python = process.env.MUSICDOCK_PYTHON || (win ? "python" : "python3");
const pyout = path.join(root,"build","helper");
const out = path.join(root,"dist","desktop");
async function build() {
  const {packager} = await import("@electron/packager");
  execFileSync(python, ["-m","PyInstaller","--noconfirm","--clean","--onedir",
    "--name","musicdock-service","--collect-submodules","musicdock",
    "--add-data",path.join(root,"web")+":web","--paths",root,"--distpath",pyout,"--workpath","build/python",
    "--specpath","build","desktop/service.py"],
    {cwd:root,stdio:"inherit"});
  const [target] = await packager({
    dir:__dirname, name:"MusicDock", out, overwrite:true, asar:true,
    icon:path.join(root,"packaging",win?"musicdock.ico":"musicdock.icns"),
    appBundleId:"com.ruic.musicdock", appCategoryType:"public.app-category.music",
    electronVersion:require("./package.json").devDependencies.electron,
    electronZipDir:process.env.ELECTRON_ZIP_DIR || undefined,
    extraResource:[path.join(pyout,"musicdock-service")],
    ignore:[/^\/test($|\/)/,/^\/__pycache__/,/^\/service.py$/,/^\/build.cjs$/]
  });
  if(process.platform === "darwin") {
    const bundle = path.join(target,"MusicDock.app");
    execFileSync("codesign",["--force","--deep","--sign","-",bundle], {stdio:"inherit"});
    execFileSync("codesign",["--verify","--deep","--strict",bundle], {stdio:"inherit"});
  }
  console.log("MusicDock", target);
}
build().catch(error => {console.error(error); process.exitCode = 1;});
