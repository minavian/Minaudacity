<p align="center">
  <a href="https://minaudacity.minavian.com">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/readme/banner-dark.svg">
      <img src="docs/readme/banner-light.svg" alt="Minaudacity" width="100%">
    </picture>
  </a>
</p>

<p align="center">
  <b>Audacity, modified to start with one button.</b><br>
  Record, cut, save. Free and open source, for Windows 10 and 11.
</p>

<p align="center">
  <a href="https://github.com/minavian/Minaudacity/releases/latest/download/Minaudacity-Setup.exe"><img src="docs/readme/download.svg" alt="Download for Windows 10 and 11" height="52"></a>
  &nbsp;
  <a href="https://minaudacity.minavian.com"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/try-dark.svg"><img src="docs/readme/try-light.svg" alt="Try it in your browser" height="52"></picture></a>
</p>

<p align="center">
  <a href="https://github.com/minavian/Minaudacity/releases/latest"><img src="https://img.shields.io/github/v/release/minavian/Minaudacity?label=version&amp;labelColor=272724&amp;color=ffa9c6" alt="Latest version"></a>
  <a href="LICENSE.txt"><img src="https://img.shields.io/badge/license-GPL_3-ffa9c6?labelColor=272724" alt="License: GPL 3"></a>
  <a href="https://www.audacityteam.org"><img src="https://img.shields.io/badge/made_from-Audacity_4.0.2-ffa9c6?labelColor=272724" alt="Made from Audacity 4.0.2"></a>
</p>

<br>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/demo-dark.webp">
    <img src="docs/readme/demo-light.webp" alt="Minaudacity opens, the record button is pressed and the words turn into the recording, then a pause is cut out and the sound is exported" width="820">
  </picture>
</p>

<br>

## Simple mode

Minaudacity is a simpler version of Audacity for Windows 10 and 11. It opens with one record button and nothing else. Press it, or drop a sound file in. Everything you need next shows up when you need it.

<table>
  <tr>
    <td width="50%" valign="top">
      <picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/cut-dark.webp"><img src="docs/readme/cut-light.webp" alt="A part of a sound is selected in pink"></picture>
      <h3>Cut what you don't want</h3>
      <p>Drag over a part and press Delete, and the gap closes. Backspace leaves the gap.</p>
    </td>
    <td width="50%" valign="top">
      <picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/effects-dark.webp"><img src="docs/readme/effects-light.webp" alt="The Effects list with Amplify, EQ, Noise reduction and Pitch"></picture>
      <h3>Four effects that matter</h3>
      <p>Amplify, EQ, noise reduction and pitch. Every other effect is one step further.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/eq-dark.webp"><img src="docs/readme/eq-light.webp" alt="The equalizer, drawn as the sound itself from deep to high"></picture>
      <h3>See what you change</h3>
      <p>The equalizer is your sound, from deep to high. Pull a part of it up or down.</p>
    </td>
    <td width="50%" valign="top">
      <picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/export-dark.webp"><img src="docs/readme/export-light.webp" alt="The panel to export, with a file name and the formats WAV, MP3, FLAC, OGG and M4A"></picture>
      <h3>Export in a few seconds</h3>
      <p>Type a name, pick WAV, MP3, FLAC, OGG or M4A, done. It asks before it overwrites anything.</p>
    </td>
  </tr>
</table>

It comes in light and dark, in four colors.

New to it? [Is there a simpler version of Audacity?](https://minaudacity.minavian.com/audacity-alternative) puts it next to Audacity, Ocenaudio and Sound Recorder, and [this](https://minaudacity.minavian.com/record-audio) shows how to record audio on Windows 10 and 11.

## Advanced mode

All of Audacity, with its menus, its tools and its effects, in the same new look. You can switch between the two at any time.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/advanced-dark.webp">
    <img src="docs/readme/advanced-light.webp" alt="Advanced mode with three tracks, their volume controls, the timeline and the tools" width="100%">
  </picture>
</p>

The part that records and changes your sound is still Audacity's. Minaudacity opens Audacity 4 projects. An Audacity 3 project is saved as a new one first, so the old one stays.

## Install

1. **[Download the installer](https://github.com/minavian/Minaudacity/releases/latest/download/Minaudacity-Setup.exe)**, about 40 MB.
2. Open it. It isn't signed, so Windows may ask once if you want to run it. Press "More info", then "Run anyway".
3. Press Install. You don't need admin rights.

An Audacity you already have stays the way it is, Minaudacity keeps its own settings.

### Good to know

- **System:** Windows 11, or Windows 10 version 1809 (late 2018) or newer, on a 64-bit Intel or AMD PC. It isn't tested on ARM.
- **Recordings and videos from a phone** open by themselves. Windows reads them, and saves M4A too. Only the N editions of Windows need Microsoft's Media Feature Pack or FFmpeg for that.
- **WebView2** draws the window. Windows normally has it, and if yours doesn't, the installer gets it from Microsoft.
- **Updates:** the app looks for a new version once a day and installs it when you press Update in the menu. You can turn that off in Preferences. Every version is on the [releases page](https://github.com/minavian/Minaudacity/releases).

## Build it yourself

<details>
<summary><b>The app</b></summary>

<br>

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

</details>

<details>
<summary><b>The installer</b></summary>

<br>

Build the app as above first, into the same folders. You also need [Inno Setup 6](https://jrsoftware.org/isdl.php). Version 6.7.3 works.

Open a Command Prompt in the Minaudacity folder and run this. If Windows can't find `ISCC.exe`, write the whole path to it. It is in the folder where Inno Setup is installed.

```bat
buildscripts\packaging\Windows\Installer\screen\make.bat
ISCC.exe buildscripts\packaging\Windows\Installer\Minaudacity.iss
```

The first line makes the window people see, the second makes `build/installer/Minaudacity-Setup.exe`.

</details>

## Thank you, Audacity

Minaudacity is a modified version of [Audacity](https://www.audacityteam.org) 4.0.2, first changed on 2026-12-23. Audacity is made by the Audacity Team, Muse Group and many contributors. Dominic Mazzoni and Roger Dannenberg started it in 1999. Its own readme is in [README-AUDACITY.md](README-AUDACITY.md).

Minaudacity is not made, reviewed or endorsed by the Audacity Team or Muse Group, so please don't send them bug reports about it. [Report them here](https://github.com/minavian/Minaudacity/issues) instead.

## License

[GNU General Public License version 3](LICENSE.txt), the same as Audacity. There is no warranty. [NOTICE.md](NOTICE.md) says what is different, where the code came from and how it is licensed.

<sub>Audacity® is a registered trademark of MuseCY SM Ltd. (Muse Group). Windows is a trademark of the Microsoft group of companies.</sub>

<br>

<p align="center">Made simple by <a href="https://minavian.com"><b>Mina Vian</b></a> :3</p>
