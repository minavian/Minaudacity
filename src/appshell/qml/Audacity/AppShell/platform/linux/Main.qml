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

    flags: Qt.Window | Qt.FramelessWindowHint
    dropAreaEnabled: false

    function toggleMaximized() {
        if (root.visibility === Window.Maximized) {
            root.showNormal()
        } else {
            root.showMaximized()
        }
    }

    readonly property bool square: root.visibility === Window.Maximized || root.visibility === Window.FullScreen || framelessWindowModel.snapped
    readonly property real round: root.square || !framelessWindowModel.composited ? 0 : 36
    readonly property size exactSize: framelessWindowModel.exactSize

    color: root.round > 0 ? "transparent" : ui.theme.backgroundPrimaryColor

    FramelessWindowModel {
        id: framelessWindowModel
        radius: root.round
    }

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

    readonly property bool asking: webShell.asking

    function closeAsked() {
        webShell.fade("window.asked")
    }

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

    function handOver(on) {
        framelessWindowModel.setLeaving(on)
    }

    Timer {
        id: closes
        onTriggered: {
            root.left = true
            if (!root.close()) {
                root.left = root.leaving = false
                framelessWindowModel.setLeaving(false)
                webShell.fade("window.back")
            }
        }
    }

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
