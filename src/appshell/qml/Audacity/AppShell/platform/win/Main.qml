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

    // the whole interface, title bar included, is the web page
    WebShell {
        id: webShell

        anchors.fill: parent

        appWindow: root
    }
}
