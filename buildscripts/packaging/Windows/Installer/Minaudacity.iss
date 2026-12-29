; one window, one button. makes build/installer/Minaudacity-Setup.exe out of the release install folder:
;   screen\make.bat     the window people see, see screen.cpp
;   ISCC.exe buildscripts\packaging\Windows\Installer\Minaudacity.iss
; a windows w/o webview2 gets it downloaded from microsoft while installing
; only for the one who installs it, so windows doesn't ask for an admin

#define Root "..\..\..\.."
#define Files Root + "\build\release\install"
#define Exe "Minaudacity4.exe"
; microsoft's own link for the whole one, x64
#define WebView "https://go.microsoft.com/fwlink/?linkid=2124701"
; same as in update.js, before 1.0 it's a beta
#define Version "0.16"

[Setup]
AppId={{7B0C6B1E-5B0E-4C55-9B1F-3D6A4E0C9A21}
AppName=Minaudacity
AppVersion=beta {#Version}
AppVerName=Minaudacity
AppPublisher=Mina Vian
AppPublisherURL=https://minaudacity.minavian.com
AppCopyright=Modified version of Audacity. Copyright (C) 1999-2026 Audacity Team and others. GNU General Public License version 3.
VersionInfoVersion={#Version}
DefaultDirName={localappdata}\Programs\Minaudacity
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
; windows 10 from the end of 2018 (1809), qt and webview2 don't run on anything older
MinVersion=10.0.17763
; the window asks for the folder, only the plain wizard needs its page
DisableDirPage=no
DisableProgramGroupPage=yes
WizardStyle=modern dynamic
WizardImageFile=installer_side.png
WizardSmallImageFile=installer_icon.png
SetupIconFile={#Root}\share\icons\AppIcon\AU4_AppIcon.ico
UninstallDisplayIcon={app}\bin\{#Exe}
ChangesAssociations=yes
CloseApplications=yes
Compression=lzma2/ultra64
SolidCompression=yes
LZMANumBlockThreads=4
OutputDir={#Root}\build\installer
OutputBaseFilename=Minaudacity-Setup

[Files]
; first, so it's there right away
Source: "{#Root}\build\installer\screen.dll"; Flags: dontcopy
; the same window says bye when it gets deleted
Source: "{#Root}\build\installer\screen.dll"; DestDir: "{app}"; DestName: "uninstall.dll"; Flags: ignoreversion
; icuuc is windows' own, opengl32sw is a slow stand-in nobody needs next to direct3d
Source: "{#Files}\*"; DestDir: "{app}"; Excludes: "*-open.exe,*-open.dll,*.pdb,icuuc.dll,opengl32sw.dll"; Flags: ignoreversion recursesubdirs createallsubdirs solidbreak
; what the build doesn't put there by itself
Source: "licenses\*"; DestDir: "{app}\licenses"; Flags: ignoreversion recursesubdirs

[InstallDelete]
; what an older version had and this one doesn't
Type: filesandordirs; Name: "{app}\bin"; Check: Ours
Type: filesandordirs; Name: "{app}\qml"; Check: Ours

[UninstallDelete]
; old ones that stepped aside while the app was open
Type: files; Name: "{app}\bin\Minaudacity4.*.bak"

[Icons]
Name: "{autoprograms}\Minaudacity"; Filename: "{app}\bin\{#Exe}"

[Registry]
; double click on a project opens it, unless audacity has them already
Root: HKCU; Subkey: "Software\Classes\Minaudacity.Project"; ValueType: string; ValueData: "Minaudacity project"; Flags: uninsdeletekey
Root: HKCU; Subkey: "Software\Classes\Minaudacity.Project\DefaultIcon"; ValueType: string; ValueData: "{app}\bin\{#Exe},1"
Root: HKCU; Subkey: "Software\Classes\Minaudacity.Project\shell\open\command"; ValueType: string; ValueData: """{app}\bin\{#Exe}"" ""%1"""
Root: HKCU; Subkey: "Software\Classes\.aup4\OpenWithProgids"; ValueType: string; ValueName: "Minaudacity.Project"; Flags: uninsdeletevalue

[Run]
Filename: "{app}\bin\{#Exe}"; Description: "Open Minaudacity"; Flags: postinstall nowait skipifsilent

[Messages]
WinVersionTooLowError=Minaudacity needs Windows 10 version 1809 (from the end of 2018) or newer. Windows Update may have a newer version for this PC.
SetupAppTitle=Minaudacity
SetupWindowTitle=Minaudacity
WizardReady=Minaudacity
ReadyLabel1=Record, cut and export sound.
ReadyLabel2b=Free. A modified version of Audacity® by Mina Vian, not made or endorsed by the Audacity Team. GNU General Public License 3.
WizardInstalling=Installing
InstallingLabel=This takes a few seconds.
FinishedHeadingLabel=It's in.
FinishedLabel=You find Minaudacity in the Start menu.
FinishedLabelNoIcons=You find Minaudacity in the Start menu.
ClickFinish=

[Code]
var
  Screen: Longint;
  Lacking: Boolean;

function ShowScreen(Setup, App: String; Update: Integer): Integer;
  external 'ShowScreen@files:screen.dll stdcall setuponly delayload';
function IsMicrosofts(FileName: String): Integer;
  external 'IsMicrosofts@files:screen.dll stdcall setuponly delayload';
function IsWindow(Wnd: Longint): Integer;
  external 'IsWindow@user32.dll stdcall';

{ where windows says it is, and where a whole one lies anyway, the app looks at the same places, see webviewFolder in webview.cpp }
function Whole(Folder: String): Boolean;
begin
  Result := (Folder <> '') and FileExists(Folder + '\EBWebView\x64\EmbeddedBrowserWebView.dll') and FileExists(Folder + '\msedgewebview2.exe');
end;

function Noted(Root: Integer): Boolean;
var
  Folder: String;
begin
  Result := RegQueryStringValue(Root, 'SOFTWARE\Microsoft\EdgeUpdate\ClientState\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'EBWebView', Folder) and Whole(Folder);
end;

function LiesIn(Root: String): Boolean;
var
  Found: TFindRec;
begin
  Result := False;
  Root := ExpandConstant(Root) + '\Microsoft\EdgeWebView\Application\';
  if FindFirst(Root + '*', Found) then
  try
    repeat Result := Whole(Root + Found.Name) until Result or not FindNext(Found);
  finally
    FindClose(Found);
  end;
end;

function Lacks: Boolean;
begin
  Result := not (Noted(HKLM32) or Noted(HKCU) or LiesIn('{commonpf32}') or LiesIn('{commonpf64}') or LiesIn('{localappdata}'));
end;

{ somebody else's bin folder stays what it is }
var
  Mine: Integer;
function Ours: Boolean;
begin
  if Mine = 0 then if FileExists(ExpandConstant('{app}\bin\{#Exe}')) then Mine := 1 else Mine := 2;
  Result := Mine = 1;
end;

{ the window starts this same file again, silent, and gets told how far it is. if it can't open, the plain wizard does it }
function InitializeSetup: Boolean;
var
  App: String;
  Update: Integer;
begin
  Result := True;
  Lacking := Lacks;
  Screen := StrToIntDef(ExpandConstant('{param:screen|0}'), 0);
  if WizardSilent then Exit;
  { an update stays where it is }
  if not RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{7B0C6B1E-5B0E-4C55-9B1F-3D6A4E0C9A21}_is1', 'InstallLocation', App)
    or not FileExists(AddBackslash(App) + 'bin\{#Exe}') then App := ExpandConstant('{localappdata}\Programs\Minaudacity');
  App := RemoveBackslashUnlessRoot(App);
  Update := Ord(FileExists(App + '\bin\{#Exe}'));
  { the app started it, see appupdate.cpp, nothing left to press }
  if (Update = 1) and (Pos('/now', Lowercase(GetCmdTail)) > 0) then Update := 2;
  try
    Result := ShowScreen(ExpandConstant('{srcexe}'), App, Update) <> 0;
  except
    Log(GetExceptionMessage);
  end;
end;

procedure Tell(Done, Phase: Integer);
begin
  if Screen <> 0 then PostMessage(Screen, $8001, Done, Phase);
end;

procedure CurInstallProgressChanged(CurProgress, MaxProgress: Integer);
begin
  if MaxProgress > 0 then Tell(Round((CurProgress * 1.0) / MaxProgress * 1000), Ord(Lacking));
end;

{ closing the window stops it }
function OnLoad(const Url, FileName: String; const Progress, ProgressMax: Int64): Boolean;
begin
  if ProgressMax > 0 then Tell(Progress * 1000 div ProgressMax, 2);
  Result := (Screen = 0) or (IsWindow(Screen) <> 0);
end;

{ what windows' list of apps starts, the plain /SILENT one next to it stays as it is }
procedure SayBye;
var
  Key: String;
begin
  Key := 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{7B0C6B1E-5B0E-4C55-9B1F-3D6A4E0C9A21}_is1';
  if RegValueExists(HKCU, Key, 'UninstallString') then
    RegWriteStringValue(HKCU, Key, 'UninstallString', '"' + ExpandConstant('{uninstallexe}') + '" /VERYSILENT /SUPPRESSMSGBOXES /NORESTART /bye=1');
end;

procedure CurStepChanged(Step: TSetupStep);
var
  Code: Integer;
  Part: String;
begin
  if Step = ssPostInstall then SayBye;
  if (Step <> ssPostInstall) or not Lacking then Exit;
  Tell(0, 2);
  Part := ExpandConstant('{tmp}\webview2.exe');
  try
    DownloadTemporaryFile('{#WebView}', 'webview2.exe', '', @OnLoad);
    if IsMicrosofts(Part) <> 1 then RaiseException('not signed by microsoft');
  except
    Log(GetExceptionMessage);
    Tell(0, 4);
    Exit;
  end;
  Tell(0, 3);
  if not Exec(Part, '/silent /install', '', SW_HIDE, ewWaitUntilTerminated, Code) or (Code <> 0) then Log(Format('webview2 0x%x', [Code]));
  if Lacks then Tell(0, 5);
end;

procedure CurPageChanged(Page: Integer);
begin
  { nothing to choose, so nothing to sum up }
  if Page = wpReady then WizardForm.ReadyMemo.Visible := False;
end;

{ ---- deleting it. windows starts the uninstaller silent and w/ /bye, see SayBye, so inno setup shows nothing itself and works behind this
  window. it lies in the temp folder meanwhile, so its file can go too }
var
  Worked: Boolean;

function ShowBye(Uninstaller, App: String): Longint;
  external 'ShowBye@{tmp}\bye.dll stdcall uninstallonly delayload';
function ByeToAll: Integer;
  external 'ByeToAll@{tmp}\bye.dll stdcall uninstallonly delayload';
procedure EndBye(Worked: Integer);
  external 'EndBye@{tmp}\bye.dll stdcall uninstallonly delayload';

function InitializeUninstall: Boolean;
begin
  Result := True;
  if ExpandConstant('{param:bye|0}') <> '1' then Exit;
  Screen := -1;
  try
    if FileCopy(ExpandConstant('{app}\uninstall.dll'), ExpandConstant('{tmp}\bye.dll'), False) then
      Screen := ShowBye(ExpandConstant('{uninstallexe}'), ExpandConstant('{app}'));
  except
    Log(GetExceptionMessage);
  end;
  if Screen <> -1 then
    Result := Screen <> 0
  else
  begin
    Screen := 0;
    Result := MsgBox('Delete Minaudacity from this PC? Your settings stay.', mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES;
  end;
end;

{ the browser part lets go of its folder a moment after the app is closed }
procedure Drop(Folder: String);
var
  I: Integer;
begin
  for I := 1 to 12 do
  begin
    if not DirExists(Folder) or DelTree(Folder, True, True, True) then Exit;
    Sleep(250);
  end;
end;

procedure CurUninstallStepChanged(Step: TUninstallStep);
begin
  if Step = usUninstall then Tell(300, 0);
  if Step = usDone then Worked := True;
  if (Step <> usPostUninstall) or (Screen = 0) then Exit;
  Tell(900, 0);
  if ByeToAll <> 1 then Exit;
  { only the app's own folders, others can lie next to them }
  Drop(ExpandConstant('{localappdata}\Minaudacity\Minaudacity'));
  Drop(ExpandConstant('{userappdata}\Minaudacity\Minaudacity'));
  DeleteFile(ExpandConstant('{userappdata}\Minaudacity\Minaudacity.ini'));
  RemoveDir(ExpandConstant('{localappdata}\Minaudacity'));
  RemoveDir(ExpandConstant('{userappdata}\Minaudacity'));
end;

{ everything is gone by now, the last words stay till somebody closes them }
procedure DeinitializeUninstall;
begin
  if Screen = 0 then Exit;
  EndBye(Ord(Worked));
  UnloadDLL(ExpandConstant('{tmp}\bye.dll'));
end;
