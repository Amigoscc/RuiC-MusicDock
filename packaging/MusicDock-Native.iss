; MusicDock 2.1 原生桌面版安装程序（Inno Setup 6）
; 编译：powershell -NoProfile -ExecutionPolicy Bypass -File packaging\build_desktop_windows.ps1
; 产物：dist\installer\MusicDock-Setup-<版本>.exe
;
; 单用户安装，不需要管理员权限。安装目录：%LOCALAPPDATA%\Programs\MusicDock
; 应用使用系统 WebView2（Windows 10/11 自带或已通过 Edge 安装），不再打包 Electron。

#define AppName "MusicDock"
#define AppNameCn "音乐坞"
#define AppVersion GetEnv("MUSICDOCK_VERSION")
#define AppPublisher "HRuiCcc"
#define AppUrl "https://github.com/HRuiCcc/RuiC-MusicDock"
#define AppExe "MusicDock.exe"

[Setup]
CloseApplications=yes
RestartApplications=no
AppId={{B7A0E5D2-6C4F-4E8A-9D31-2F7A8C1B5E64}
AppName={#AppName} {#AppNameCn}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppNameCn} {#AppVersion}
AppPublisher={#AppPublisher}
AppPublisherURL={#AppUrl}
AppSupportURL={#AppUrl}
AppUpdatesURL={#AppUrl}
DefaultDirName={localappdata}\Programs\{#AppName}
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\dist\installer
OutputBaseFilename={#AppName}-Setup-{#AppVersion}
SetupIconFile=musicdock.ico
UninstallDisplayIcon={app}\musicdock.ico
UninstallDisplayName={#AppName} {#AppNameCn}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0

[Languages]
Name: "chinesesimp"; MessagesFile: "Languages\ChineseSimplified.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; GroupDescription: "附加任务："; Flags: checkedonce
Name: "autostart"; Description: "开机自动启动（可选）"; GroupDescription: "附加任务："; Flags: unchecked

[InstallDelete]
; 从旧版 Electron 安装升级时清理旧运行时文件。
Type: filesandordirs; Name: "{app}\locales"
Type: filesandordirs; Name: "{app}\resources"
Type: files; Name: "{app}\*.dll"
Type: files; Name: "{app}\*.pak"
Type: files; Name: "{app}\*.bin"
Type: files; Name: "{app}\*.dat"
Type: files; Name: "{app}\*.json"
Type: files; Name: "{app}\LICENSE"
Type: files; Name: "{app}\LICENSES.chromium.html"
Type: files; Name: "{app}\version"

[Files]
Source: "..\dist\native\MusicDock\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{group}\{#AppName} {#AppNameCn}"; Filename: "{app}\{#AppExe}"; IconFilename: "{app}\musicdock.ico"
Name: "{group}\卸载 {#AppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#AppName} {#AppNameCn}"; Filename: "{app}\{#AppExe}"; IconFilename: "{app}\musicdock.ico"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "{#AppName}"; ValueData: """{app}\{#AppExe}"""; Flags: uninsdeletevalue; Tasks: autostart

[Run]
Filename: "{app}\{#AppExe}"; Description: "立即启动 {#AppName}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{app}"
