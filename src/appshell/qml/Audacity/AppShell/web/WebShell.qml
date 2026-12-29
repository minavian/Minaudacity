/*
 * Audacity: A Digital Audio Editor
 */
import QtQuick
import QtQuick.Window

import Muse.Interactive
import Muse.Ui
import Muse.UiComponents

import Audacity.AppShell
import Audacity.Cloud
import Audacity.Project
import Audacity.ProjectScene

// no visuals here, the interface is the web page in web/ui
// this only starts the c++ models the page works with, and keeps qml dialogs opening
Item {
    id: root

    readonly property bool asking: sheets.stack.open.length > 0
    required property var appWindow

    signal faded
    function fade(name) {
        webBridge.emitToPage(name)
    }

    readonly property string homeUri: "audacity://home"
    readonly property string projectUri: "audacity://project"

    property string pageUri: homeUri
    property bool started: false

    property QtObject exporter: null
    property QtObject oldExporter: null

    property bool answered: false
    function answerFirst() {
        if (root.started && !root.answered && (webView.shown || root.failed)) {
            root.answered = true
            Qt.callLater(interactiveProvider.onPageOpened)
        }
    }
    onFailedChanged: root.answerFirst()

    function minimize() {
        root.appWindow.showMinimizedWithSavePreviousState()
    }

    function openExporter() {
        if (!root.exporter && webApi.hasProject) {
            root.exporter = sheets.makeExporter()
            webBridge.publish("exporter", root.exporter)
        }
    }

    // what was picked stays picked, only the sample rate follows the tracks again unless it was used
    function closeExporter(used) {
        if (!root.exporter) {
            return
        }
        root.exporter.main.apply()
        if (!used) {
            root.exporter.main.setExportSampleRate("")
        }
        webBridge.unpublish("exporter")
        root.oldExporter?.destroy()
        root.oldExporter = root.exporter
        root.exporter = null
        exporterEnd.start()
    }

    // a dialog it opened may still be running inside of it
    Timer {
        id: exporterEnd
        interval: 500
        repeat: true
        onTriggered: {
            if (!root.asking) {
                stop()
                root.oldExporter?.destroy()
                root.oldExporter = null
            }
        }
    }

    function toggleMaximized() {
        webView.toggleMaximized()
    }

    InteractiveProvider {
        id: interactiveProvider

        topParent: root
        openElsewhere: sheets.make

        onRequestedDockPage: function (uri, params) {
            root.pageUri = uri.toString()
            root.appWindow.opacity = 1.0
            // the start waits for the first page to answer later, or no effects get loaded. looking for them takes a while,
            // so they come once there is something to see
            if (!root.started) {
                root.started = true
                root.answerFirst()
                return
            }
            // the others at once, a dropped file opens its progress right after and that used to be taken for the page,
            // play and record stayed off then
            interactiveProvider.onPageOpened()
        }
    }

    WebApi {
        id: webApi
    }

    AppUpdate {
        id: appUpdate
    }

    AppMenuModel {
        id: appMenuModel
    }

    WavePeaks {
        id: wavePeaks
    }

    ProjectsPageModel {
        id: projectsPageModel
    }

    RecentProjectsModel {
        id: recentProjectsModel
    }

    WebSheets {
        id: sheets

        anchors.fill: parent
        bridge: webBridge
        pageApi: webApi
        failed: webView.error !== ""
        onPreferencesWanted: root.closeExporter(false)
    }

    QtObject {
        id: shell

        readonly property string page: root.pageUri
        readonly property bool maximized: root.appWindow.visibility === Window.Maximized
        readonly property bool fullScreen: root.appWindow.visibility === Window.FullScreen
        readonly property bool active: root.appWindow.active
        // corners, width and height in pixels of the screen, the page draws the window's shape from it
        readonly property string shape: root.appWindow.round * webView.ratio + " " + webView.pixels
    }

    WebBridge {
        id: webBridge

        onPageEvent: function (name, data) {
            switch (name) {
            case "window.drag":
                root.appWindow.startSystemMove()
                break
            case "window.resize":
                root.appWindow.startSystemResize((data.includes("t") ? Qt.TopEdge : 0) | (data.includes("b") ? Qt.BottomEdge : 0)
                                                 | (data.includes("l") ? Qt.LeftEdge : 0) | (data.includes("r") ? Qt.RightEdge : 0))
                break
            case "window.minimize":
                root.minimize()
                break
            case "window.cut":
                webView.tellCut(true)
                break
            case "window.maximize":
                root.toggleMaximized()
                break
            case "window.close":
                root.appWindow.close()
                break
            case "window.left":
                root.faded()
                break
            case "export.prepare":
                root.openExporter()
                break
            case "export.done":
                root.closeExporter(data === true)
                break
            case "url.open":
                api.launcher.openUrl(data)
                break
            case "page.open":
                api.launcher.open(data)
                break
            case "history.open":
                sheets.open("audacity://history")
                break
            case "page.drawn":
                if (webView.shown) {
                    webBridge.emitToPage("page.shown")
                } else {
                    webView.reveal()
                }
                break
            case "page.first":
                webView.keepFirst(data.colors, data.words)
                break
            case "page.canvasFocus":
                if (projectLoader.item) {
                    projectLoader.item.focusTracks()
                }
                break
            case "files.open":
                webApi.openFiles(data.paths)
                break
            case "files.drop":
                if (projectLoader.item) {
                    projectLoader.item.dropFiles(data)
                }
                break
            }
        }

        Component.onCompleted: {
            webApi.init()
            wavePeaks.init()
            appMenuModel.load()
            recentProjectsModel.load()

            webBridge.publish("shell", shell)
            webBridge.publish("api", webApi)
            webBridge.publish("update", appUpdate)
            webBridge.publish("menu", appMenuModel)
            webBridge.publish("waves", wavePeaks)
            webBridge.publish("projects", projectsPageModel)
            webBridge.publish("recent", recentProjectsModel)
            webBridge.publish("sheets", sheets.stack)
        }
    }

    Loader {
        id: projectLoader

        // home page keeps nothing of the project alive, same as before
        active: root.pageUri === root.projectUri
        sourceComponent: WebProject {
            bridge: webBridge
        }
    }

    readonly property bool failed: webView.error !== ""
    readonly property bool drawn: webView.shown && !root.failed

    WebView {
        id: webView

        anchors.fill: parent

        bridge: webBridge
        waves: wavePeaks
        zoom: webApi.textScale
        frame: root.appWindow.exactSize

        onShownChanged: {
            webBridge.emitToPage("page.shown")
            root.answerFirst()
        }
    }

    StyledTextLabel {
        anchors.centerIn: parent
        width: Math.min(parent.width - 80, 460)

        visible: webView.error !== ""
        wrapMode: Text.WordWrap
        text: qsTrc("appshell", "The interface needs the Microsoft Edge WebView2 Runtime.") + "\n" + webView.error
    }
}
