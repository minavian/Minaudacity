/*
 * Audacity: A Digital Audio Editor
 */
import QtQuick
import QtQml.Models

import Muse.Ui

import Audacity.Automation
import Audacity.Playback
import Audacity.ProjectScene
import Audacity.Record
import Audacity.Spectrogram
import Audacity.TrackEdit

// models of the open project, the page does the drawing
Item {
    id: root

    required property var bridge

    function focusTracks() {
        tracksNavModel.activateDefaultNavigation()
    }

    function dropFiles(data) {
        dropController.startImportSession()
        dropController.probeAudioFiles(data.paths)
        // a file that doesn't open needs none, one w/ more than two channels needs a few
        const count = dropController.requiredTracksCount()
        dropController.prepareConditionalTracks(data.trackId, count)
        const trackIds = dropController.draggedTracksIds(data.trackId, count)
        dropController.handleDroppedFiles(trackIds, data.time)
        dropController.endImportSession()
    }

    // name is what makes the arrow keys and clip shortcuts work on the tracks
    NavigationSection {
        id: tracksSection
        name: "TrackViewSection"
        order: 3
    }

    TrackNavigationModel {
        id: tracksNavModel
    }

    TimelineContext {
        id: timelineContext

        onContextMenuRequested: root.bridge.emitToPage("timeline.menu")
    }

    TimelineContextMenuModel {
        id: timelineMenu
    }
    CanvasContextMenuModel {
        id: canvasMenu
    }
    SelectionContextMenuModel {
        id: selectionMenu
    }
    ClipContextMenuModel {
        id: clipMenu
    }
    MultiClipContextMenuModel {
        id: multiClipMenu
    }
    LabelContextMenuModel {
        id: labelMenu
    }
    TrackContextMenuModel {
        id: trackMenu
    }

    PlaybackStateModel {
        id: playbackState
    }
    PlayRegionModel {
        id: playRegion
    }
    LeadInRecordingIndicatorModel {
        id: leadIn
    }
    TracksViewStateModel {
        id: tracksViewState
    }

    PlayCursorController {
        id: playCursor
        context: timelineContext
    }

    PlayPositionActionController {
        id: playPositionActions
        context: timelineContext
    }

    PlayRegionController {
        id: playRegionController
        context: timelineContext
    }

    SplitToolController {
        id: splitTool
        context: timelineContext
    }

    SelectionViewController {
        id: selection
        context: timelineContext
        resistancePx: 20
    }

    TrackItemsMoveController {
        id: mover
        context: timelineContext

        onGuidelineChanged: function (time) {
            root.bridge.emitToPage("guideline", time)
        }
    }

    ViewTracksListModel {
        id: tracks

        onEscapePressed: root.bridge.emitToPage("escape")
    }

    PanelTracksListModel {
        id: trackHeaders
    }
    PlaybackToolBarModel {
        id: transport
    }
    PlaybackToolBarCustomiseModel {
        id: transportSetup
    }
    UndoRedoToolBarModel {
        id: undoRedo
    }
    ProjectToolBarModel {
        id: projectBar
    }
    WorkspacesToolBarModel {
        id: workspaces
    }
    SelectionStatusModel {
        id: selectionStatus
    }
    HistoryPanelModel {
        id: history
    }
    PlaybackMeterModel {
        id: meter
    }
    PlaybackMeterPanelModel {
        id: master
    }
    AudioSetupContextMenuModel {
        id: audioSetupMenu
    }
    RealtimeEffectListItemMenuModel {
        id: effectMenu
    }
    DropController {
        id: dropController
    }

    // gain curve of the clip under the pointer
    ClipGainModel {
        id: gain
    }

    TrackSpectrogramContextMenuModel {
        id: spectralMenu
    }

    RealtimeEffectSectionModel {
        id: effectsSection
    }

    RealtimeEffectListModel {
        id: trackEffects
    }
    AddEffectMenuModel {
        id: addTrackEffect
    }

    RealtimeEffectListModel {
        id: masterEffects
        isMasterTrack: true
    }
    AddEffectMenuModel {
        id: addMasterEffect
        isMasterTrack: true
    }

    // mouse work on the tracks, the page sends the pointer and what it hit, order of the calls matters
    QtObject {
        id: gestures

        property var pressedKey: null
        property bool moved: false
        property real startX: 0
        property real startY: 0

        readonly property int moveThreshold: 5

        function hover(x, y, overClip) {
            timelineContext.updateMousePositionTime(x)
            tracksViewState.setMouseY(y)
            const track = tracksViewState.trackAtPosition(x, y)
            if (splitTool.hoveredTrack !== track) {
                splitTool.hoveredTrack = track
            }
            splitTool.clipHovered = overClip
            splitTool.mouseMove(x)
            if (!mover.active) {
                const time = timelineContext.findGuideline(timelineContext.positionToTime(x, true))
                root.bridge.emitToPage("guideline", timelineContext.isGuidelineValid(time) ? time : null)
            }
        }

        // key is set when a clip or label header was hit, spectro when it was a spectrogram
        function press(x, y, key, extend, spectro) {
            moved = false
            startX = x
            startY = y
            pressedKey = key

            if (mover.keyboardActive) {
                mover.finish()
            }
            if (tracksViewState.altPressed) {
                return
            }

            timelineContext.updateMousePositionTime(x)
            tracksViewState.setMouseY(y)

            const splitting = splitTool.active && splitTool.trackSplittable(tracksViewState.trackAtPosition(x, y))
            if (key && !splitting) {
                mover.start(key)
                return
            }

            root.focusTracks()

            const time = timelineContext.positionToTime(x)
            if (!extend && !splitting) {
                playCursor.beginSeekGesture(time, x, y)
            }
            if (!splitting) {
                selection.onPressed(time, y, hitOf(spectro))
                selection.resetSelectedItems()
            }
            splitTool.mouseDown(x)
        }

        function move(x, y) {
            timelineContext.updateMousePositionTime(x)
            tracksViewState.setMouseY(y)
            if (mover.keyboardActive) {
                return
            }

            splitTool.mouseMove(x)
            playCursor.updateSeekGesture(x, y)

            if (mover.active && !moved && (Math.abs(x - startX) > moveThreshold || Math.abs(y - startY) > moveThreshold)) {
                moved = true
            }

            if (mover.active) {
                if (moved) {
                    mover.update()
                    timelineContext.startAutoScroll(timelineContext.mousePositionTime())
                }
            } else {
                selection.onPositionChanged(timelineContext.positionToTime(x), y)
            }
        }

        // itemKey is whatever is under the pointer, header or not
        function release(x, y, itemKey) {
            if (mover.keyboardActive) {
                return
            }

            if (!moved && itemKey) {
                const host = hostOf(itemKey.trackId())
                if (host && host.isLabels) {
                    host.items.toggleTracksDataSelectionByLabel(itemKey)
                } else if (host) {
                    host.items.handleClipRelease(itemKey)
                }
            }

            if (mover.active) {
                mover.finish()
                timelineContext.stopAutoScroll()
            } else {
                splitTool.mouseUp(x)

                if (selection.selectionInProgress) {
                    selection.onReleased(timelineContext.positionToTime(x), y)
                    if (playCursor.endSeekGesture()) {
                        playCursor.setPlaybackRegionByTime(timelineContext.selectionStartTime, timelineContext.selectionEndTime)
                    }
                } else {
                    playCursor.cancelSeekGesture()
                }
            }

            if (!itemKey && !moved) {
                selection.resetSelectedItems()
            }
            pressedKey = null
        }

        function cancel() {
            playCursor.cancelSeekGesture()
            selection.cancelSelectionGesture()
            timelineContext.stopAutoScroll()
            if (mover.cancel()) {
                timelineContext.updateSelectedItemTime()
            }
            pressedKey = null
        }

        function doubleClick(x, y, itemKey) {
            if (splitTool.active && splitTool.trackSplittable(tracksViewState.trackAtPosition(x, y))) {
                return
            }
            if (itemKey) {
                selection.selectItemData(itemKey)
                playCursor.seekToTimeKeepingView(timelineContext.selectedItemStartTime)
                playCursor.setPlaybackRegionByTime(timelineContext.selectedItemStartTime, timelineContext.selectedItemEndTime)
            } else {
                selection.selectTrackAudioData(y)
                playCursor.seekToTimeKeepingView(timelineContext.selectionStartTime)
                playCursor.setPlaybackRegionByTime(timelineContext.selectionStartTime, timelineContext.selectionEndTime)
            }
        }

        function hitOf(spectro) {
            return spectro ? SpectrogramHitFactory.createSpectrogramHit(spectro.trackId, spectro.channel, spectro.top, spectro.height) : SpectrogramHitFactory.createNullSpectrogramHit()
        }

        function frequencyStart(spectro, top) {
            selection.startSelectionVerticalResize(hitOf(spectro), top)
        }

        function frequencyMove(y, completed) {
            selection.updateSelectionVerticalResize(y, completed)
        }

        function edgeStart(key) {
            hostOf(key.trackId()).items.startEditItem(key)
        }

        // action: shrink for a single clip, auto when the selected ones go together
        function edgeMove(key, left, stretch, action, x, y, completed) {
            timelineContext.updateMousePositionTime(x)
            tracksViewState.setMouseY(y)

            const items = hostOf(key.trackId()).items
            if (stretch) {
                left ? items.stretchLeftClip(key, completed, action) : items.stretchRightClip(key, completed, action)
            } else {
                left ? items.trimLeftClip(key, completed, action) : items.trimRightClip(key, completed, action)
            }
            edgeAfter(items, key, left, completed)
        }

        function labelEdgeMove(key, left, linkedKey, unlink, x, y, completed) {
            timelineContext.updateMousePositionTime(x)
            tracksViewState.setMouseY(y)

            const items = hostOf(key.trackId()).items
            left ? items.stretchLabelLeft(key, linkedKey, unlink, completed) : items.stretchLabelRight(key, linkedKey, unlink, completed)
            edgeAfter(items, key, left, completed)
        }

        function edgeAfter(items, key, left, completed) {
            if (completed) {
                timelineContext.stopAutoScroll()
                items.endEditItem(key)
                root.bridge.emitToPage("guideline", null)
                return
            }
            timelineContext.startAutoScroll(timelineContext.mousePositionTime())
            if (items.containsItem(key)) {
                const time = items.findGuideline(key, left ? Direction.Left : Direction.Right)
                root.bridge.emitToPage("guideline", timelineContext.isGuidelineValid(time) ? time : null)
            }
        }

        function edgeCancel(key) {
            timelineContext.stopAutoScroll()
            hostOf(key.trackId()).items.cancelItemDragEdit(key)
        }

        function rulerSeek(x) {
            const time = Math.max(0, timelineContext.positionToTime(x))
            playCursor.seekToTime(time, playbackState.isPlaying || timelineContext.playbackOnRulerClickEnabled)
            playCursor.setPlaybackRegionByTime(time, time)
        }

        function playheadDrag(x) {
            playCursor.seekToTime(Math.max(0, timelineContext.positionToTime(x)))
        }

        function selectionResize(anchorTime, x, completed) {
            timelineContext.updateMousePositionTime(x)
            selection.onSelectionHorizontalResize(anchorTime, timelineContext.positionToTime(x, true), completed)
        }
    }

    function hostOf(trackId) {
        for (let i = 0; i < trackHosts.count; ++i) {
            const host = trackHosts.objectAt(i)
            if (host && host.trackId == trackId) {
                return host
            }
        }
        return null
    }

    // one of these per track
    Instantiator {
        id: trackHosts

        model: tracks

        delegate: QtObject {
            id: host

            required property var trackId
            required property int trackType

            readonly property bool isLabels: trackType === TrackType.LABEL

            property TrackViewStateModel view: TrackViewStateModel {
                trackId: host.trackId
            }

            property TrackRulerModel ruler: TrackRulerModel {
                isStereo: host.trackType === TrackType.STEREO
                height: host.view.trackHeight
                channelHeightRatio: host.view.channelHeightRatio
            }

            property var items: host.isLabels ? labelsComponent.createObject(host) : clipsComponent.createObject(host)

            property Component clipsComponent: Component {
                TrackClipsListModel {
                    context: timelineContext
                    moveController: mover
                    trackId: host.trackId
                }
            }

            property Component labelsComponent: Component {
                TrackLabelsListModel {
                    context: timelineContext
                    moveController: mover
                    trackId: host.trackId
                }
            }

            Component.onCompleted: {
                view.init()
                items.init()
                if (!isLabels) {
                    ruler.trackId = trackId
                    ruler.init()
                }
                root.bridge.publish("track:" + trackId, host)
            }

            Component.onDestruction: root.bridge.unpublish("track:" + trackId)
        }
    }

    readonly property var published: ({
            "timeline": timelineContext,
            "gestures": gestures,
            "gain": gain,
            "spectralMenu": spectralMenu,
            "timelineMenu": timelineMenu,
            "canvasMenu": canvasMenu,
            "selectionMenu": selectionMenu,
            "clipMenu": clipMenu,
            "multiClipMenu": multiClipMenu,
            "labelMenu": labelMenu,
            "trackMenu": trackMenu,
            "playback": playbackState,
            "playRegion": playRegion,
            "playRegionController": playRegionController,
            "leadIn": leadIn,
            "tracksView": tracksViewState,
            "playCursor": playCursor,
            "splitTool": splitTool,
            "selection": selection,
            "mover": mover,
            "tracks": tracks,
            "trackHeaders": trackHeaders,
            "transport": transport,
            "transportSetup": transportSetup,
            "undoRedo": undoRedo,
            "projectBar": projectBar,
            "workspaces": workspaces,
            "selectionStatus": selectionStatus,
            "history": history,
            "meter": meter,
            "master": master,
            "audioSetupMenu": audioSetupMenu,
            "effectMenu": effectMenu,
            "effectsSection": effectsSection,
            "trackEffects": trackEffects,
            "addTrackEffect": addTrackEffect,
            "masterEffects": masterEffects,
            "addMasterEffect": addMasterEffect
        })

    Component.onCompleted: {
        tracksNavModel.init(tracksSection);

        // same order as the old canvas, tracks go last since they are the heavy part
        timelineContext.init(1000)
        playbackState.init()
        playRegion.init()
        leadIn.init()
        selection.load()
        canvasMenu.load()
        selectionMenu.load()
        splitTool.init(root)
        playRegionController.init()
        playCursor.init()
        playPositionActions.init()
        tracksViewState.init()
        mover.init()
        selectionStatus.init()
        meter.init()
        master.init()
        effectMenu.init()
        gain.init()
        spectralMenu.init()
        addTrackEffect.init()
        addMasterEffect.init()
        timelineMenu.load()
        transport.load()
        transportSetup.load()
        undoRedo.load()
        projectBar.load()
        workspaces.load()
        effectsSection.load()
        trackEffects.load()
        addTrackEffect.load()
        masterEffects.load()
        addMasterEffect.load()
        trackHeaders.load()
        tracks.load()

        for (const name in published) {
            bridge.publish(name, published[name])
        }
    }

    Component.onDestruction: {
        for (const name in published) {
            bridge.unpublish(name)
        }
    }
}
