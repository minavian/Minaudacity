/*
 * SPDX-License-Identifier: GPL-3.0-only
 * MuseScore-CLA-applies
 *
 * MuseScore
 * Music Composition & Notation
 *
 * Copyright (C) 2021 MuseScore BVBA and others
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3 as
 * published by the Free Software Foundation.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */
import QtQuick
import QtQuick.Window

import Muse.Ui
import Muse.UiComponents
import Audacity.AppShell

AppWindow {
    id: root

    function toggleMaximized() {
        if (root.visibility === Window.Maximized) {
            root.showNormal()
        } else {
            root.showMaximized()
        }
    }

    // windows can't round by more than 8, so the window itself is see-through and the page draws its shape.
    // filling the screen or snapped to its side it's square, like all the others
    readonly property bool square: root.visibility === Window.Maximized || root.visibility === Window.FullScreen || framelessWindowModel.snapped
    readonly property real round: root.square ? 0 : 36
    readonly property size exactSize: framelessWindowModel.exactSize

    color: "transparent"

    FramelessWindowModel {
        id: framelessWindowModel
        radius: root.round
    }

    // only until the page is there, the exe's empty window shows through when there is one
    Rectangle {
        visible: !webShell.drawn && (!framelessWindowModel.startWindow || webShell.failed)

        width: root.exactSize.width || parent.width
        height: root.exactSize.height || parent.height

        radius: root.round
        color: ui.theme.backgroundPrimaryColor
    }

    Component.onCompleted: {
        framelessWindowModel.init()
    }

    // closing waits for the answer
    readonly property bool asking: webShell.asking

    // from the taskbar or w/ alt and f4 while a page is open, it asks there what to keep, see closeAll in sheets.js
    function closeAsked() {
        webShell.fade("window.asked")
    }

    // windows fades out what closes, but not a window that's see-through, it was just gone. so the page fades all of it
    // and the window closes when nothing is left to see, applicationactioncontroller asks for it
    property bool leaving: false
    property bool left: false

    function leave() {
        if (root.leaving) {
            return
        }
        root.leaving = true
        const seen = webShell.drawn && root.visible && root.visibility !== Window.Minimized
        if (seen) {
            framelessWindowModel.setLeaving(true)
            webShell.fade("window.leave")
        }
        closes.interval = seen ? 500 : 0
        closes.start()
    }

    // the setup of an update takes the place of the window, its shadow too, see appupdate.cpp
    function handOver(on) {
        framelessWindowModel.setLeaving(on)
    }

    // the page says when it's done, or it takes too long
    Timer {
        id: closes
        onTriggered: {
            root.left = true
            if (!root.close()) {
                // something kept it open
                root.left = root.leaving = false
                framelessWindowModel.setLeaving(false)
                webShell.fade("window.back")
            }
        }
    }

    // the whole interface, title bar included, is the web page
    WebShell {
        id: webShell

        anchors.fill: parent

        appWindow: root

        onFaded: {
            if (closes.running) {
                closes.interval = 0
                closes.restart()
            }
        }
    }
}
