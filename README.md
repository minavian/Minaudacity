# Minaudacity

Minaudacity is a free sound editor for Windows 11. It is a modified version of [Audacity](https://www.audacityteam.org) 4.0.2 by Mina Vian.

It starts in **simple mode**. There is one record button, or you drop a sound file in. Then you cut out what you don't want and export the rest. Amplify, equalizer, noise reduction and pitch are one simple control at the bottom of the window.

**Advanced mode** is all of Audacity, with its menus, its tools and its effects. You can switch between the two at any time. Both have a new look, but the part that records and changes your sound is still Audacity's.

You can try it in your browser first, at [minaudacity.minavian.com](https://minaudacity.minavian.com).

## Get it

**[Download Minaudacity for Windows 11](https://github.com/minavian/Minaudacity/releases/latest/download/Minaudacity-Setup.exe)** (free, about 40 MB)

- The installer is not signed, so Windows may ask once if you want to run it. Press "More info", then "Run anyway".
- You don't need admin rights.
- The window is drawn by Microsoft's WebView2, which Windows 11 normally has already. If your PC lacks it, the installer downloads it from Microsoft, so that PC needs internet while installing.

## Build it on Windows

You need:

- Git
- Visual Studio 2022 or its Build Tools, with "Desktop development with C++". CMake and Ninja come with that.
- Qt 6.10.1 for MSVC 2022 64-bit, with these additional libraries: Qt 5 Compatibility Module, Qt Network Authorization, Qt Shader Tools and Qt State Machines

Open the "x64 Native Tools Command Prompt for VS 2022" and run this. Change `C:/Qt` if your Qt is somewhere else.

```bat
git clone https://github.com/minavian/Minaudacity.git
cd Minaudacity
cmake -S . -B build/release -G Ninja -DCMAKE_BUILD_TYPE=Release -DAU4_BUILD_MODE=release -DMUSE_ENABLE_UNIT_TESTS=OFF -DMUSE_COMPILE_USE_CCACHE=OFF -DCMAKE_PREFIX_PATH=C:/Qt/6.10.1/msvc2022_64 -DCMAKE_INSTALL_PREFIX="%CD%/build/release/install"
cmake --build build/release
cmake --install build/release
```

The first `cmake` line downloads the other libraries, so it needs internet. When all of it is done, the app is `build/release/install/bin/Minaudacity4.exe`.

## Make the installer

Build the app as above first, into the same folders. You also need [Inno Setup 6](https://jrsoftware.org/isdl.php). Version 6.7.3 works.

Open a Command Prompt in the Minaudacity folder and run this. If Windows can't find `ISCC.exe`, write the whole path to it. It is in the folder where Inno Setup is installed.

```bat
buildscripts\packaging\Windows\Installer\screen\make.bat
ISCC.exe buildscripts\packaging\Windows\Installer\Minaudacity.iss
```

The first line makes the window people see, the second makes `build/installer/Minaudacity-Setup.exe`.

## License and names

Minaudacity is under the GNU General Public License version 3, the same as Audacity. The full text is in [LICENSE.txt](LICENSE.txt). There is no warranty.

It was first changed on 2026-12-23. It is not made, reviewed or endorsed by the Audacity Team. Audacity is a registered trademark of its owner. [NOTICE.md](NOTICE.md) says what is different, where the code came from and how it is licensed.

Please don't send bug reports about Minaudacity to the Audacity project.

Everything below is the original Audacity readme.

---

# Audacity

[![Coverage](https://s3.us-east-1.amazonaws.com/extensions.musescore.org/test/code_coverage/au_coverage_badge.svg)](https://github.com/audacity/audacity/actions/workflows/au4_check_unit_tests.yml)

[**Audacity**](https://www.audacityteam.org) is an easy-to-use, multi-track audio editor and recorder for Windows, macOS, GNU/Linux and other operating systems. More info can be found on https://www.audacityteam.org

## This repository is currently undergoing major structural change.

We're currently working on Audacity 4, which means an entirely new UI and also refactorings aplenty. As such, the `master` branch is currently not particularly friendly to new contributors. It is still possible to submit patches to Audacity 3.x; make sure you branch off `audacity3` if you choose to do so. Build instructions for 3.x can be found [here](https://github.com/audacity/audacity/blob/release-3.7.0/BUILDING.md); build instructions for Audacity 4 can be found [here](https://github.com/audacity/audacity/blob/master/BUILDING.md).

You can stay updated with our efforts on [YouTube](https://youtube.com/@audacity), [Discord](https://discord.gg/audacity) and [our blog](https://audacityteam.org/blog).

## License

Audacity is open source software licensed GPLv3. Most code files are GPLv2-or-later, with the notable exceptions being `/au3/lib-src` (which contains third party libraries), as well as VST3-related code. Documentation is licensed CC-by 3.0 unless otherwise noted. Details can be found in the [license file](LICENSE.txt).
