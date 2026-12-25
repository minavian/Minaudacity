@echo off
rem makes build\installer\screen.dll, 32 bit like inno setup
setlocal
cd /d "%~dp0"
set OUT=..\..\..\..\..\build\installer\obj
if not exist %OUT% mkdir %OUT%
if not "%VSCMD_ARG_TGT_ARCH%"=="x86" for /f "usebackq delims=" %%i in (`"%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe" -products * -latest -property installationPath`) do call "%%i\VC\Auxiliary\Build\vcvarsall.bat" x64_x86 >nul
rc /nologo /fo %OUT%\screen.res screen.rc || exit /b 1
cl /nologo /std:c++17 /utf-8 /O2 /MT /EHsc /W3 %* /Fo%OUT%\ screen.cpp %OUT%\screen.res /LD /Fe%OUT%\..\screen.dll /link /IMPLIB:%OUT%\screen.lib d3d11.lib dxgi.lib d2d1.lib dwrite.lib dcomp.lib dxguid.lib user32.lib shell32.lib advapi32.lib ole32.lib gdi32.lib wintrust.lib crypt32.lib || exit /b 1
