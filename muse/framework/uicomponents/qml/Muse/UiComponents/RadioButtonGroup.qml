/*
 * SPDX-License-Identifier: GPL-3.0-only
 * MuseScore-CLA-applies
 *
 * MuseScore Studio
 * Music Composition & Notation
 *
 * Copyright (C) 2021 MuseScore Limited and others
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
import QtQuick.Controls

StyledListView {
    id: root

    property alias radioButtonGroup: buttonGroup

    implicitHeight: orientation === ListView.Vertical
                    ? contentHeight
                    : Math.max(1, contentItem.childrenRect.height)
    implicitWidth: contentWidth

    spacing: 4

    opacity: root.enabled ? 1.0 : ui.theme.itemOpacityDisabled
    orientation: ListView.Horizontal
    interactive: false
    clip: false

    ButtonGroup {
        id: buttonGroup
    }

    // one pill for the whole group, it slides to whatever gets picked
    Rectangle {
        id: slidingPill

        readonly property Item target: buttonGroup.checkedButton
        readonly property bool isUsed: Boolean(target) && target.parent === parent && Boolean(target.usesSlidingPill)
        property bool ready: false

        parent: root.contentItem
        z: -1

        visible: isUsed
        color: isUsed ? target.checkedColor : "transparent"
        radius: isUsed ? target.radius : 0

        x: isUsed ? target.x : x
        y: isUsed ? target.y : y
        width: isUsed ? target.width : width
        height: isUsed ? target.height : height

        onIsUsedChanged: Qt.callLater(function() { slidingPill.ready = slidingPill.isUsed })

        Behavior on x { enabled: slidingPill.ready; MotionNumber {} }
        Behavior on y { enabled: slidingPill.ready; MotionNumber {} }
        Behavior on width { enabled: slidingPill.ready; MotionNumber {} }
        Behavior on color { enabled: slidingPill.ready; MotionColor {} }
    }
}
