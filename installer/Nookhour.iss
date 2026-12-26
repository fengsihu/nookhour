; 时隅 Nookhour 1.6.0 per-user installer
; This is the source for the next packaging run. Do not rebuild the release
; installer until the user explicitly asks for a package.
#define MyAppName "时隅 Nookhour"
#define MyAppVersion "1.6.0"
#define MyAppId "08D25DBD-9AE9-47E9-A525-1C7825F99D69"
#define MyAppExe "runtime\pythonw.exe"
#define SourceRoot "..\installer_build"

[Setup]
AppId={{08D25DBD-9AE9-47E9-A525-1C7825F99D69}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher=Nookhour
DefaultDirName={localappdata}\Programs\Nookhour
DefaultGroupName=时隅
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\安装包
OutputBaseFilename=Nookhour-Setup-1.6.0
SetupIconFile=..\timetrace.ico
UninstallDisplayIcon={app}\timetrace.ico
UninstallDisplayName={#MyAppName}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
UsePreviousAppDir=yes
AllowNoIcons=yes
LicenseFile={#SourceRoot}\payload\LICENSE
SourceDir={#SourceRoot}

[Languages]
Name: "chinesesimp"; MessagesFile: "ChineseSimplified.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; GroupDescription: "快捷方式："; Flags: checkedonce
Name: "autostart"; Description: "登录 Windows 时自动启动时隅（静默到托盘）"; GroupDescription: "启动选项："; Flags: checkedonce
Name: "launch"; Description: "安装完成后启动时隅"; GroupDescription: "安装完成后："; Flags: checkedonce

[InstallDelete]
Type: files; Name: "{autodesktop}\时迹.lnk"
Type: files; Name: "{userprograms}\时迹\时迹.lnk"
Type: files; Name: "{userprograms}\时迹\使用说明.lnk"
Type: files; Name: "{userprograms}\时迹\卸载时迹.lnk"

[Files]
Source: "payload\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autodesktop}\时隅"; Filename: "{app}\{#MyAppExe}"; Parameters: """{app}\desktop.py"""; WorkingDir: "{app}"; IconFilename: "{app}\timetrace.ico"; Comment: "时隅 · 软件使用时长记录"; Tasks: desktopicon
Name: "{group}\时隅"; Filename: "{app}\{#MyAppExe}"; Parameters: """{app}\desktop.py"""; WorkingDir: "{app}"; IconFilename: "{app}\timetrace.ico"; Comment: "时隅 · 软件使用时长记录"
Name: "{group}\使用说明"; Filename: "{app}\使用说明.txt"; WorkingDir: "{app}"
Name: "{group}\卸载时隅"; Filename: "{uninstallexe}"

[Registry]
; Keep the legacy value name so an existing 时迹 auto-start entry is upgraded in place.
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "TimeTrace"; ValueData: """{app}\{#MyAppExe}"" ""{app}\desktop.py"" --background"; Flags: uninsdeletevalue; Tasks: autostart

[Run]
Filename: "{app}\{#MyAppExe}"; Parameters: """{app}\desktop.py"""; WorkingDir: "{app}"; Description: "启动时隅"; Flags: nowait postinstall skipifsilent; Tasks: launch

[Code]
var
  LanguagePage: TInputOptionWizardPage;

function SelectedAppLanguage: String;
begin
  if LanguagePage.Values[1] then
    Result := 'en'
  else if LanguagePage.Values[2] then
    Result := 'ja'
  else
    Result := 'zh';
end;

procedure InitializeWizard;
begin
  LanguagePage := CreateInputOptionPage(
    wpSelectDir,
    '界面语言 / App language',
    '选择时隅的界面语言',
    '安装完成后首次启动会使用此语言；之后可以在设置中随时修改。',
    True,
    False
  );
  LanguagePage.Add('中文');
  LanguagePage.Add('English');
  LanguagePage.Add('日本語');
  LanguagePage.Values[0] := True;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  DataDir: String;
  Marker: String;
begin
  if CurStep = ssPostInstall then
  begin
    DataDir := ExpandConstant('{app}\data');
    Marker := DataDir + '\installer-language.txt';
    { Never overwrite an existing user preference during an upgrade. }
    if not FileExists(DataDir + '\settings.json') then
    begin
      ForceDirectories(DataDir);
      SaveStringToFile(Marker, SelectedAppLanguage, False);
    end;
  end;
end;

function VersionPart(const Value: String; Index: Integer): Integer;
var
  Rest: String;
  Dot: Integer;
  I: Integer;
begin
  Rest := Value;
  for I := 1 to Index - 1 do
  begin
    Dot := Pos('.', Rest);
    if Dot = 0 then
      Rest := ''
    else
      Rest := Copy(Rest, Dot + 1, Length(Rest));
  end;
  Dot := Pos('.', Rest);
  if Dot > 0 then
    Rest := Copy(Rest, 1, Dot - 1);
  Result := StrToIntDef(Rest, 0);
end;

function CompareVersions(const Left, Right: String): Integer;
var
  I: Integer;
  A, B: Integer;
begin
  for I := 1 to 4 do
  begin
    A := VersionPart(Left, I);
    B := VersionPart(Right, I);
    if A < B then
    begin
      Result := -1;
      Exit;
    end;
    if A > B then
    begin
      Result := 1;
      Exit;
    end;
  end;
  Result := 0;
end;

var
  DetectedVersion: String;
  DetectedLocation: String;

function IsProductName(const Name: String): Boolean;
begin
  { Timenook 是 1.5.x 的旧品牌名，必须继续识别，否则升级会当成全新安装 }
  Result := (Pos('Nookhour', Name) > 0) or (Pos('Timenook', Name) > 0)
    or (Pos('时隅', Name) > 0) or (Pos('时迹', Name) > 0);
end;

procedure ReadCandidate(Root: Integer; const Key: String);
var
  Name, Version, Location: String;
begin
  if RegQueryStringValue(Root, Key, 'DisplayName', Name) and IsProductName(Name) then
  begin
    if RegQueryStringValue(Root, Key, 'DisplayVersion', Version) then
    begin
      if (DetectedVersion = '') or (CompareVersions(Version, DetectedVersion) >= 0) then
      begin
        DetectedVersion := Version;
        if RegQueryStringValue(Root, Key, 'InstallLocation', Location) then
          DetectedLocation := Location;
      end;
    end;
  end;
end;

procedure ScanRoot(Root: Integer; const Base: String);
var
  Names: TArrayOfString;
  I: Integer;
begin
  if RegGetSubkeyNames(Root, Base, Names) then
  begin
    for I := 0 to GetArrayLength(Names) - 1 do
      ReadCandidate(Root, Base + '\' + Names[I]);
  end;
end;

function DetectInstalled(): Boolean;
var
  Base, Key: String;
begin
  DetectedVersion := '';
  DetectedLocation := '';
  Base := 'Software\Microsoft\Windows\CurrentVersion\Uninstall';
  Key := Base + '\{' + '{#MyAppId}' + '}_is1';
  ReadCandidate(HKCU, Key);
  ReadCandidate(HKLM, Key);
  if DetectedVersion = '' then
  begin
    ScanRoot(HKCU, Base);
    ScanRoot(HKLM, Base);
  end;
  Result := DetectedVersion <> '';
end;

function LaunchInstalled(): Boolean;
var
  InstallDir, Pythonw, Desktop: String;
  ErrorCode: Integer;
begin
  InstallDir := DetectedLocation;
  if InstallDir = '' then
    InstallDir := ExpandConstant('{app}');
  if Copy(InstallDir, Length(InstallDir), 1) <> '\' then
    InstallDir := InstallDir + '\';
  Pythonw := InstallDir + 'runtime\pythonw.exe';
  Desktop := InstallDir + 'desktop.py';
  if (not FileExists(Pythonw)) or (not FileExists(Desktop)) then
  begin
    Result := False;
    Exit;
  end;
  Result := ShellExec('', Pythonw, '"' + Desktop + '"', InstallDir, SW_SHOWNORMAL, ewNoWait, ErrorCode);
end;

function InitializeSetup(): Boolean;
var
  Installed: String;
  Comparison: Integer;
begin
  Result := True;
  if DetectInstalled() then
  begin
    Installed := DetectedVersion;
    Comparison := CompareVersions(Installed, '{#MyAppVersion}');
    if Comparison > 0 then
    begin
      MsgBox('检测到已安装更高版本 ' + Installed + '，当前安装包是 {#MyAppVersion}。' + #13#10 +
             '为避免降级，安装已取消。', mbInformation, MB_OK);
      Result := False;
      Exit;
    end;
    if Comparison = 0 then
    begin
      if LaunchInstalled() then
      begin
        SuppressibleMsgBox('检测到已安装相同版本 {#MyAppVersion}，正在启动时隅。', mbInformation, MB_OK, IDOK);
        Result := False;
        Exit;
      end;
      MsgBox('检测到已安装相同版本，但无法自动启动时隅。' + #13#10 +
             '将继续执行修复安装，数据不会受影响。', mbInformation, MB_OK);
    end;
    MsgBox('检测到已安装旧版本 ' + Installed + '，将覆盖更新到 {#MyAppVersion}。' + #13#10 +
           '使用记录、设置和自定义内容会保留。', mbInformation, MB_OK);
  end;

  if not DirExists(ExpandConstant('{commonpf32}\Microsoft\EdgeWebView\Application')) then
    MsgBox('没有检测到 Microsoft Edge WebView2 Runtime。时隅的桌面窗口需要它，请先从微软官网安装 WebView2 Runtime。', mbInformation, MB_OK);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  DataDir: String;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    DataDir := ExpandConstant('{app}\data');
    if DirExists(DataDir) then
    begin
      if MsgBox('是否保留使用记录、设置、分类规则和自定义背景？' + #13#10 + #13#10 +
                '选择“是”：保留数据在安装目录中。' + #13#10 +
                '选择“否”：彻底删除全部数据。', mbConfirmation, MB_YESNO or MB_DEFBUTTON1) = IDNO then
        DelTree(DataDir, True, True, True);
    end;
  end;
end;
