# Notice

Minaudacity is a modified version of [Audacity](https://github.com/audacity/audacity) 4.0.2.

- Modified by Mina Vian, first changed on 2026-12-23.
- It is not made, reviewed, supported or endorsed by the Audacity Team, Muse Group or MuseScore.
- Please don't send bug reports about Minaudacity to the Audacity project.

## License

Minaudacity as a whole is under the GNU General Public License version 3, the same as Audacity. The full text is in [LICENSE.txt](LICENSE.txt).

Single files keep the license and copyright lines they came with. Many are GPL version 2 or later. The libraries in `au3/lib-src` and `muse/framework` keep their own licenses, found next to them. The documentation is CC BY 3.0.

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

The Muse framework was a git submodule. It is now a normal folder here, since some of its files are changed.

## What is different

Changed on 2026-12-23:

- New name, app icon, project icon, splash screen and About banner.
- Settings are kept in their own folder, apart from an installed Audacity.
- The update checker, usage reporting and the startup promotions are off.
- Minaudacity does not take over `audacity://` links from an installed Audacity.

The git history lists every changed file.
