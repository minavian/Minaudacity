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

ScrollBar {
    id: root

    property color color: ui.theme.fontPrimaryColor
    property alias border: thumb.border

    property real thickness: 8
    property real minimumSizeInPixels: 30

    readonly property bool isVertical: orientation === Qt.Vertical
    readonly property bool isScrollbarNeeded: size > 0.0 && size < 1.0

    visible: isScrollbarNeeded
    padding: 4
    minimumSize: minimumSizeInPixels / (isVertical ? height : width)

    contentItem: Rectangle {
        id: handle

        implicitWidth: root.thickness
        implicitHeight: root.thickness

        // thin until it's needed
        readonly property bool isWide: root.hovered || root.pressed
        property real inset: isWide ? 0 : root.thickness / 2 - 1.5
        Behavior on inset { MotionNumber { duration: ui.theme.motionFast } }

        radius: root.thickness / 2
        color: "transparent"
        opacity: 0.0
        visible: false

        property bool forcedActive: false

        Rectangle {
            id: thumb

            anchors.fill: parent
            anchors.leftMargin: root.isVertical ? handle.inset : 0
            anchors.rightMargin: root.isVertical ? handle.inset : 0
            anchors.topMargin: root.isVertical ? 0 : handle.inset
            anchors.bottomMargin: root.isVertical ? 0 : handle.inset

            radius: Math.min(width, height) / 2
            color: root.color
        }

        states: [
            State {
                name: "active"
                when: root.policy === ScrollBar.AlwaysOn || (root.active && root.isScrollbarNeeded) || handle.forcedActive

                PropertyChanges {
                    target: handle
                    visible: true
                    opacity: root.pressed ? 0.7 : handle.isWide ? 0.5 : 0.3
                }
            }
        ]

        transitions: Transition {
            from: "active"

            SequentialAnimation {
                PauseAnimation { duration: 200 }

                NumberAnimation {
                    target: handle
                    property: "opacity"
                    duration: ui.theme.motionBase
                    to: 0.0
                }

                PropertyAction {
                    target: handle
                    property: "visible"
                }
            }
        }
    }

    function activate() {
        handle.forcedActive = true
        Qt.callLater(function() {
            handle.forcedActive = false
        })
    }
}
