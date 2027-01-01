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
import Audacity.BuiltinEffectsCollection
import Audacity.Cloud
import Audacity.Effects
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
    required property var pageApi

    // only one can have the settings open, the export of the round button has to be done w/ them first
    signal preferencesWanted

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
            "audacity://history": null,
            "muse://workspace/create": null
        })

    // effects that have a control of their own at the bottom of the window, the others are windows
    readonly property var tunes: [
        {
            "name": "_amplify_",
            "kind": "amplify",
            "models": AmplifyViewModelFactory
        },
        {
            "name": "_graphic eq_",
            "kind": "eq",
            "models": GraphicEqViewModelFactory
        },
        {
            "name": "_noise reduction_",
            "kind": "noise",
            "models": NoiseReductionViewModelFactory
        },
        {
            "name": "_change pitch_",
            "kind": "pitch",
            "models": ChangePitchViewModelFactory
        }
    ]

    function makeTune(instanceId) {
        const id = root.pageApi.effectOf(instanceId).toLowerCase()
        const one = root.tunes.find(t => id.startsWith("effect_audacity_") && id.includes(t.name))
        if (!one) {
            return null
        }

        const item = sheet.createObject(root, {
            "uri": "tune",
            "params": {
                "kind": one.kind
            }
        })
        item.model = tune.createObject(item, {
            "sheet": item,
            "models": one.models,
            "instanceId": instanceId
        })
        return item
    }

    // a page nobody in the engine waits for
    function open(uri) {
        const item = root.make(uri, {})
        if (item) {
            item.closed.connect(() => Qt.callLater(() => item.destroy()))
            item.show()
        }
    }

    // the same models w/o a dialog, for the panel behind the round button
    function makeExporter() {
        return exportAudio.createObject(root)
    }

    function make(uri, params) {
        const key = uri.toString();
        // may come before the page has loaded, it shows as soon as it has
        if (root.failed || !root.visible) {
            return null
        }
        if (key === "audacity://effects/destructive_viewer") {
            return root.makeTune(Number(params.instanceId))
        }
        if (!(key in root.kinds)) {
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

            function raise() {
            }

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
        id: tune

        QtObject {
            id: tuner

            required property var sheet
            required property var models
            required property int instanceId

            property QtObject fx: null
            property DestructiveEffectViewerDialogModel start: DestructiveEffectViewerDialogModel {
                instanceId: tuner.instanceId
            }
            property EffectPresetsBarModel presets: EffectPresetsBarModel {
                instanceId: tuner.instanceId
                persistLastUsedPreset: true
            }

            // a preview keeps the engine busy from inside, so the end waits its turn
            function finish(good) {
                fx.stopPreview()
                Qt.callLater(() => {
                    if (good) {
                        presets.commitSelectedPreset()
                    } else {
                        start.rollbackSettings()
                        presets.restoreInitialPresetState()
                    }
                    // the effect goes away w/ the sheet, nobody may ask it anything after that
                    for (const one of [fx, presets, start]) {
                        root.bridge.forget(one)
                    }
                    good ? sheet.accept() : sheet.reject()
                })
            }

            Component.onCompleted: {
                start.load()
                fx = models.createModel(tuner, instanceId)
                fx.init()
                presets.load()
                // as loud as it goes w/o distortion, unless there is a preset for it
                if (sheet.params.kind === "amplify" && (presets.preset === "" || presets.preset === "default")) {
                    fx.newPeakValue = 0
                }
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
            property AppearancePreferencesModel look: AppearancePreferencesModel {}
            property AccountModel account: AccountModel {}

            Component.onCompleted: {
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
                root.preferencesWanted()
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
