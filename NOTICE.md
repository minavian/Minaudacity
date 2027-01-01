# Notice

Minaudacity is a modified version of [Audacity](https://github.com/audacity/audacity) 4.0.2.

- Modified by Mina Vian, first changed on 2026-12-23.
- It is not made, reviewed, supported or endorsed by the Audacity Team, Muse Group or MuseScore.
- Please don't send bug reports about Minaudacity to the Audacity project.

## License

Minaudacity as a whole is under the GNU General Public License version 3, the same as Audacity. The full text is in [LICENSE.txt](LICENSE.txt).

Single files keep the license and copyright lines they came with. Many are GPL version 2 or later. The libraries in `muse/framework` and `src/au3wrap/thirdparty` keep their own licenses, found next to them. The documentation is CC BY 3.0.

There is no warranty, to the extent the law allows.

## Names and logos

Audacity is a registered trademark of its owner. The name is used here only to say what this version is based on. The Audacity logo, app icon, project icon, splash screen and About banner are replaced with original artwork.

"Audacity 3 files", "Audacity 4 files" and the "Audacity" effect family are still named that way in the app, since they describe the file formats and effects that came from Audacity.

## Where the code came from

| Part | Source | Version |
| --- | --- | --- |
| Audacity | https://github.com/audacity/audacity | tag `Audacity-4.0.2`, commit `747249776` |
| Muse framework, in `muse/` | https://github.com/musescore/muse_framework | commit `dc29e8c4dde7bb7de379f74f19a71034e889099f` |
| Dependency recipes, in `muse_deps/` | https://github.com/musescore/muse_deps | commit `bf433c8f4f6f9d9897aa78d9fddcb2bbd02e42dc`, unmodified |
| Microsoft WebView2 SDK, used by the Windows build | https://www.nuget.org/packages/Microsoft.Web.WebView2 | 1.0.4370.26, unmodified |
| Microsoft WebView2 Runtime, not included, the installer gets it from Microsoft on a PC that has none | https://go.microsoft.com/fwlink/?linkid=2124701 | a separate program under Microsoft's own terms |
| Inter, a few letters of it in the installer's window | https://github.com/rsms/inter | 4.1, under the SIL Open Font License in `buildscripts/packaging/Windows/Installer/licenses/inter` |

The Muse framework was a git submodule. It is now a normal folder here, since some of its files are changed.

## What is different

Changed on 2026-12-23:

- New name, app icon, project icon, splash screen and About banner.
- Settings are kept in their own folder, apart from an installed Audacity.
- The update checker, usage reporting and the startup promotions are off.
- Minaudacity does not take over `audacity://` links from an installed Audacity.

Changed on 2026-12-24:

- The interface on Windows is redesigned and rebuilt as a web page shown with Microsoft Edge WebView2. The page is part of the app and nothing in it is loaded from the internet. The audio engine underneath is still Audacity's.
- On Linux the same web page is shown with Qt WebEngine, using the Qt installation it is built against. Computer sound recording uses the default output monitor through PulseAudio.
- The plugin manager, the label editor and a few other windows still use Qt, with a new look.
- New tracks start in a neutral color, and spectrograms start in gray. Both can be changed in the app.
- On Windows the "Restore the default layout" menu item is gone, since there are no movable panels.

Changed on 2026-12-25 and 2026-12-26:

- Amplify, equalizer, noise reduction and pitch are part of the page now, without a window of their own.
- There is no setup at the first start. Advanced mode asks its three questions the first time it opens.
- An installer for Windows with its own window.

The git history lists every changed file.

## Libraries in the installed app

The app is built with these. Their license texts are in the `licenses` folder of the installed app, or in [LICENSE.txt](LICENSE.txt) where they are used under the GPL.

| Part | Source | License |
| --- | --- | --- |
| Qt 6.10.1, unmodified | https://download.qt.io/official_releases/qt/6.10/6.10.1/ | used here under the GNU GPL version 3. What Qt itself is made of is listed at https://doc.qt.io/qt-6/licenses-used-in-qt.html |
| qwebchannel.js, in `src/appshell/qml/Audacity/AppShell/web/ui` | https://github.com/qt/qtwebchannel | 6.11.1, unmodified; GNU GPL version 3 or GNU LGPL version 3 |
| KDDockWidgets, in `muse/framework/dockwindow/thirdparty` | https://github.com/KDAB/KDDockWidgets | GNU GPL version 3 |
| tft and loop-tempo-estimator | see `muse_deps/recipes` | GNU GPL version 3 |
| Steinberg VST 3 SDK and ASIO SDK | see `muse_deps/recipes` | used here under the GNU GPL version 3, parts of the VST 3 SDK under a BSD license |
| Nyquist, pffft, picojson | see `muse_deps/recipes` | BSD style licenses |
| pugixml, RapidJSON, PortMixer, the kors libraries | see `muse_deps/recipes`, `src/au3wrap/thirdparty` and `muse/framework/global/thirdparty` | MIT style licenses |
| SQLite | https://sqlite.org | public domain |
| Microsoft Visual C++ runtime and `d3dcompiler_47.dll` | Microsoft | Microsoft's own terms |

All other libraries, such as wxWidgets, FLAC, LAME, mpg123, libsndfile, Opus and Vorbis, are in the `licenses` folder too. The recipe of each one in `muse_deps/recipes` says which version it is and where its source code is.

VST is a trademark of Steinberg Media Technologies GmbH. ASIO is a trademark and software of Steinberg Media Technologies GmbH.

## WebView2 SDK license

A small part of the WebView2 SDK is built into the Windows app. It comes with this license:

```text
Copyright (C) Microsoft Corporation. All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

   * Redistributions of source code must retain the above copyright
notice, this list of conditions and the following disclaimer.
   * Redistributions in binary form must reproduce the above
copyright notice, this list of conditions and the following disclaimer
in the documentation and/or other materials provided with the
distribution.
   * The name of Microsoft Corporation, or the names of its contributors
may not be used to endorse or promote products derived from this
software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```
