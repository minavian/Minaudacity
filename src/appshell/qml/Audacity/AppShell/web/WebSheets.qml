/*
 * Audacity: A Digital Audio Editor
 */
import QtQuick
import QtQml.Models

import Muse.Interactive
import Muse.Shortcuts
import Muse.UiComponents
import Muse.Workspace

import Audacity.AppShell
import Audacity.Cloud
import Audacity.Export
import Audacity.Playback
import Audacity.Preferences
import Audacity.ProjectScene
import Audacity.Spectrogram
import Audacity.TrackEdit

// dialogs the web page draws, everything not listed here still opens as a window
Item {
    id: root

    required property var bridge

    // page can't load, windows have to do
    property bool failed: false
    onFailedChanged: {
        if (failed) {
            stack.open.slice().reverse().forEach(item => item.reject())
        }
    }

    // the page shows these on top of each other, last one is the active one
    readonly property QtObject stack: QtObject {
        property var open: []
    }

    // null needs nothing from the engine but its parameters
    readonly property var kinds: ({
            "muse://interactive/standard": null,
            "muse://interactive/progress": progress,
            "audacity://trackedit/custom_rate": null,
            "audacity://trackedit/custom_time": null,
            "audacity://trackedit/delete_behavior": null,
            "audacity://trackedit/delete_behavior_followup": null,
            "audacity://playback/loop_region_in_out": null,
            "audacity://effects/presets/input_name": null,
            "audacity://effects/missing_plugins": null,
            "audacity://project/asklocationtype": null,
            "audacity://projectscene/addnewlabeltrack": labelTrack,
            "audacity://projectscene/editpitchandspeed": pitchAndSpeed,
            "audacity://project/export": exportAudio,
            "audacity://project/export/metadata": metadata,
            "audacity://project/export/labels": exportLabels,
            "audacity://about/audacity": about,
            "audacity://preferences": preferences,
            "audacity://firstLaunchSetup": firstLaunch,
            "muse://workspace/create": null
        })

    // the same models w/o a dialog, for the panel behind the round button
    function makeExporter() {
        return exportAudio.createObject(root)
    }

    function make(uri, params) {
        const key = uri.toString()
        // may come before the page has loaded, it shows as soon as it has
        if (root.failed || !root.visible || !(key in root.kinds)) {
            return null
        }

        const item = sheet.createObject(root, {
            "uri": key,
            "params": params ?? {}
        })
        const kind = root.kinds[key]
        if (kind) {
            item.model = kind.createObject(item, {
                "params": item.params
            })
        }
        return item
    }

    Component {
        id: sheet

        QtObject {
            id: self

            property string uri: ""
            property var params: ({})
            property QtObject model: null
            property string objectId: ""
            property var ret: ({
                    "errcode": 0
                })

            // the window it belongs to, the engine looks it up from here
            readonly property var contentItem: root

            signal opened
            signal closed

            function show() {
                root.stack.open = root.stack.open.concat([self])
                opened()
            }

            function hide() {
                if (root.stack.open.indexOf(self) < 0) {
                    return
                }
                root.stack.open = root.stack.open.filter(item => item !== self)
                closed()
            }

            function raise() {}

            function answer(value) {
                ret = {
                    "errcode": 0,
                    "value": value
                }
                hide()
            }

            function accept() {
                ret = {
                    "errcode": 0
                }
                hide()
            }

            function reject() {
                ret = {
                    "errcode": 3
                }
                hide()
            }
        }
    }

    Component {
        id: progress

        QtObject {
            id: holder

            property var params: ({})
            property ProgressDialogModel progress: ProgressDialogModel {
                onFinished: root.stack.open.find(item => item.model === holder)?.hide()
            }

            Component.onCompleted: progress.load(params.progress)
        }
    }

    Component {
        id: labelTrack

        QtObject {
            property var params: ({})
            property AddNewLabelTrackModel labels: AddNewLabelTrackModel {}
        }
    }

    Component {
        id: pitchAndSpeed

        QtObject {
            id: clipHolder

            property var params: ({})
            property PitchAndSpeedChangeModel clip: PitchAndSpeedChangeModel {
                onCloseDialogRequested: root.stack.open.find(item => item.model === clipHolder)?.hide()
            }

            Component.onCompleted: clip.load(params.trackId, params.clipId)
        }
    }

    Component {
        id: exportAudio

        QtObject {
            id: exportHolder

            property var params: ({})
            property ExportPreferencesModel main: ExportPreferencesModel {
                onExportCompleted: root.stack.open.find(item => item.model === exportHolder)?.accept()
            }
            property CustomFFmpegPreferencesModel ffmpeg: CustomFFmpegPreferencesModel {}
            property DynamicExportOptionsModel options: DynamicExportOptionsModel {}
            property FilePickerModel files: FilePickerModel {
                filter: exportHolder.main.fileFilter()
                dir: exportHolder.main.suggestedFilePath
            }

            Component.onCompleted: {
                main.init()
                ffmpeg.init()
                options.init()
            }
        }
    }

    Component {
        id: metadata

        QtObject {
            property var params: ({})
            property MetadataModel tags: MetadataModel {}

            Component.onCompleted: tags.load()
        }
    }

    Component {
        id: exportLabels

        QtObject {
            property var params: ({})
            property ExportLabelsModel main: ExportLabelsModel {}
            property FilePickerModel files: FilePickerModel {
                dir: main.directoryPath
            }

            Component.onCompleted: main.init(params.trackId ?? null)
        }
    }

    Component {
        id: about

        QtObject {
            property var params: ({})
            property AboutModel about: AboutModel {}
        }
    }

    Component {
        id: firstLaunch

        QtObject {
            property var params: ({})
            property FirstLaunchSetupModel setup: FirstLaunchSetupModel {}
            property AppearancePreferencesModel look: AppearancePreferencesModel {}
            property AccountModel account: AccountModel {}

            Component.onCompleted: {
                setup.load()
                look.init()
                account.init()
            }
        }
    }

    Component {
        id: preferences

        QtObject {
            id: prefs

            property var params: ({})

            property PreferencesModel main: PreferencesModel {}
            property GeneralPreferencesModel general: GeneralPreferencesModel {}
            property UpdatePreferencesModel updates: UpdatePreferencesModel {}
            property UsageInfoPreferencesModel usage: UsageInfoPreferencesModel {}
            property CustomFFmpegPreferencesModel ffmpeg: CustomFFmpegPreferencesModel {}
            property AppearancePreferencesModel look: AppearancePreferencesModel {}
            property CommonAudioApiConfigurationModel audio: CommonAudioApiConfigurationModel {}
            property MeterModel meter: MeterModel {}
            property EditPreferencesModel edit: EditPreferencesModel {}
            property PlaybackPreferencesModel playback: PlaybackPreferencesModel {}
            property RecordingPreferencesModel recording: RecordingPreferencesModel {}
            property PlaybackStateModel state: PlaybackStateModel {}
            property MusicPreferencesModel music: MusicPreferencesModel {}
            property WorkspaceListModel workspaces: WorkspaceListModel {}
            property GlobalSpectrogramSettingsModel spectrogram: GlobalSpectrogramSettingsModel {}
            property ScaleSectionParameterListModel spectrogramScale: ScaleSectionParameterListModel {
                settingsModel: prefs.spectrogram
            }
            property ColorSectionParameterListModel spectrogramColors: ColorSectionParameterListModel {
                settingsModel: prefs.spectrogram
            }
            property AlgorithmSectionParameterListModel spectrogramMethod: AlgorithmSectionParameterListModel {
                settingsModel: prefs.spectrogram
            }
            property ExportPreferencesPageModel saving: ExportPreferencesPageModel {}
            property ShortcutsModel shortcuts: ShortcutsModel {}
            property PluginPreferencesModel plugins: PluginPreferencesModel {}
            property FilePickerModel files: FilePickerModel {}

            property ItemSelectionModel picked: ItemSelectionModel {
                model: prefs.shortcuts
            }

            function pickShortcut(row) {
                picked.select(shortcuts.index(row, 0), ItemSelectionModel.ClearAndSelect)
                shortcuts.selection = picked.selection
            }

            Component.onCompleted: {
                main.load(params.currentPageId ?? "")
                general.load()
                ffmpeg.init()
                look.init()
                audio.load()
                meter.init()
                edit.init()
                state.init()
                playback.init()
                music.init()
                workspaces.load()
                saving.init()
                shortcuts.load()
                plugins.init()
            }
        }
    }
}
