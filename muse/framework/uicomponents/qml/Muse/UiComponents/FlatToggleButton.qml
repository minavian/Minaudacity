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

import Muse.Ui
import Muse.UiComponents

FocusScope {
    id: root

    property alias navigation: navCtrl

    property alias icon: buttonIcon.iconCode
    property bool checked: false

    property string toolTipTitle: ""
    property string toolTipDescription: ""
    property string toolTipShortcut: ""

    property bool transparent: false
    property color normalColor: transparent ? "transparent" : ui.theme.buttonColor
    property color hoverHitColor: ui.theme.buttonColor
    property color checkedColor: ui.theme.accentColor

    signal toggled()

    implicitHeight: ui.theme.defaultButtonSize
    implicitWidth: ui.theme.defaultButtonSize

    opacity: root.enabled ? 1.0 : ui.theme.itemOpacityDisabled

    NavigationControl {
        id: navCtrl
        name: root.objectName != "" ? root.objectName : "FlatToggleButton"
        enabled: root.enabled && root.visible

        accessible.role: MUAccessible.RadioButton
        accessible.checked: root.checked

        onTriggered: root.toggled()
    }

    Rectangle {
        id: backgroundRect
        anchors.fill: parent

        NavigationFocusBorder { navigationCtrl: navCtrl }

        color: root.checked ? root.checkedColor : root.normalColor
        opacity: root.checked ? 1 : ui.theme.buttonOpacityNormal
        scale: mouseArea.pressed ? 0.94 : 1

        Behavior on color { MotionColor {} }
        Behavior on opacity { MotionNumber { duration: ui.theme.motionFast } }
        Behavior on scale { MotionNumber { duration: ui.theme.motionFast } }

        border.width: ui.theme.borderWidth
        border.color: ui.theme.strokeColor
        radius: height / 2
    }

    StyledIconLabel {
        id: buttonIcon
        anchors.fill: parent

        color: root.checked ? ui.theme.contrastColor(root.checkedColor) : ui.theme.fontPrimaryColor
        Behavior on color { MotionColor {} }
    }

    MouseArea {
        id: mouseArea
        anchors.fill: parent

        enabled: root.enabled
        hoverEnabled: true

        onClicked: {
            navigation.requestActiveByInteraction()
            root.toggled()
        }

        onPressed: {
            ui.tooltip.hide(root, true)
        }

        onContainsMouseChanged: {
            if (!Boolean(root.toolTipTitle)) {
                return
            }

            if (mouseArea.containsMouse) {
                ui.tooltip.show(root, root.toolTipTitle, root.toolTipDescription, root.toolTipShortcut)
            } else {
                ui.tooltip.hide(root)
            }
        }
    }

    states: [
        State {
            name: "HOVERED"
            when: mouseArea.containsMouse && !mouseArea.pressed

            PropertyChanges {
                target: backgroundRect
                color: root.checked ? root.checkedColor : root.hoverHitColor
                opacity: root.checked ? 0.88 : ui.theme.buttonOpacityHover
            }
        },

        State {
            name: "PRESSED"
            when: mouseArea.pressed

            PropertyChanges {
                target: backgroundRect
                color: root.checked ? root.checkedColor : root.hoverHitColor
                opacity: root.checked ? 0.76 : ui.theme.buttonOpacityHit
            }
        }
    ]
}
