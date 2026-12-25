; one window, one button. makes build/installer/Minaudacity-Setup.exe out of the release install folder:
;   screen\make.bat     the window people see, see screen.cpp
;   ISCC.exe buildscripts\packaging\Windows\Installer\Minaudacity.iss
; only for the one who installs it, so windows doesn't ask for an admin

#define Root "..\..\..\.."
#define Files Root + "\build\release\install"
#define Exe "Minaudacity4.exe"
#define Version GetVersionNumbersString(Files + "\bin\" + Exe)

[Setup]
AppId={{7B0C6B1E-5B0E-4C55-9B1F-3D6A4E0C9A21}
AppName=Minaudacity
AppVersion={#Copy(Version, 1, RPos('.', Version) - 1)}
AppVerName=Minaudacity
AppPublisher=Mina Vian
AppPublisherURL=https://minaudacity.minavian.com
AppCopyright=Modified version of Audacity. Copyright (C) 1999-2026 Audacity Team and others. GNU General Public License version 3.
VersionInfoVersion={#Version}
DefaultDirName={localappdata}\Programs\Minaudacity
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
; windows 11
MinVersion=10.0.22000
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
Source: "{#Files}\*"; DestDir: "{app}"; Excludes: "*-open.exe,*.pdb"; Flags: ignoreversion recursesubdirs createallsubdirs solidbreak

[InstallDelete]
; what an older version had and this one doesn't
Type: filesandordirs; Name: "{app}\bin"; Check: Ours
Type: filesandordirs; Name: "{app}\qml"; Check: Ours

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

function ShowScreen(Setup, App: String; Update: Integer): Integer;
  external 'ShowScreen@files:screen.dll stdcall setuponly delayload';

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
begin
  Result := True;
  Screen := StrToIntDef(ExpandConstant('{param:screen|0}'), 0);
  if WizardSilent then Exit;
  { an update stays where it is }
  if not RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{7B0C6B1E-5B0E-4C55-9B1F-3D6A4E0C9A21}_is1', 'InstallLocation', App)
    or not FileExists(AddBackslash(App) + 'bin\{#Exe}') then App := ExpandConstant('{localappdata}\Programs\Minaudacity');
  App := RemoveBackslashUnlessRoot(App);
  try
    Result := ShowScreen(ExpandConstant('{srcexe}'), App, Ord(FileExists(App + '\bin\{#Exe}'))) <> 0;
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
  if MaxProgress > 0 then Tell(Round(CurProgress / MaxProgress * 1000), 0);
end;

procedure CurPageChanged(Page: Integer);
begin
  { nothing to choose, so nothing to sum up }
  if Page = wpReady then WizardForm.ReadyMemo.Visible := False;
end;
