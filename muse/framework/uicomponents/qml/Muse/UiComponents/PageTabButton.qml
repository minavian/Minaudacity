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

import Muse.Ui
import Muse.UiComponents

RadioDelegate {
    id: root

    property Component iconComponent: null
    property string title: ""
    property bool iconOnly: false

    property int orientation: Qt.Vertical
    readonly property bool isVertical: orientation === Qt.Vertical

    property font normalStateFont: ui.theme.largeBodyFont
    property font selectedStateFont: ui.theme.largeBodyFont

    property alias navigation: navCtrl

    height: isVertical ? 36 : 44

    spacing: 30
    leftPadding: 0
    rightPadding: 0

    onToggled: {
        navigation.requestActiveByInteraction()
    }

    NavigationControl {
        id: navCtrl
        name: root.objectName
        enabled: root.enabled && root.visible

        accessible.role: MUAccessible.RadioButton
        accessible.name: root.title
        accessible.checked: root.checked

        onActiveChanged: {
            if (navCtrl.active) {
                root.forceActiveFocus()
            }
        }

        onTriggered: root.toggled()
    }

    // read by the group for the sliding pill
    readonly property bool usesSlidingPill: ListView.view instanceof RadioButtonGroup
    property color checkedColor: ui.theme.accentColor
    readonly property real radius: height / 2
    readonly property color contentColor: checked ? ui.theme.contrastColor(checkedColor) : ui.theme.fontPrimaryColor

    background: Rectangle {
        id: backgroundRect
        anchors.fill: parent

        radius: root.radius

        color: root.checked && !root.usesSlidingPill ? root.checkedColor : ui.theme.buttonColor
        opacity: root.checked && !root.usesSlidingPill ? 1 : 0

        Behavior on opacity { MotionNumber { duration: ui.theme.motionFast } }
    }

    NavigationFocusBorder {
        navigationCtrl: navCtrl
        radius: root.radius + 2
    }

    contentItem: Item {
        anchors.fill: parent
        anchors.leftMargin: root.leftPadding
        anchors.rightMargin: root.rightPadding

        implicitWidth: root.leftPadding + contentRow.implicitWidth + root.rightPadding
        implicitHeight: contentRow.implicitHeight

        TextMetrics {
            id: textMetricsNormal
            font: root.normalStateFont
            text: root.title
        }

        TextMetrics {
            id: textMetricsSelected
            font: root.selectedStateFont
            text: root.title
        }

        Row {
            id: contentRow
            anchors.fill: parent
            spacing: root.spacing

            Loader {
                anchors.verticalCenter: parent.verticalCenter
                sourceComponent: root.iconComponent
                visible: Boolean(root.iconComponent)
            }

            StyledTextLabel {
                id: textLabel
                anchors.verticalCenter: parent.verticalCenter

                horizontalAlignment: root.isVertical ? Text.AlignHCenter : Text.AlignLeft
                font: root.checked ? root.selectedStateFont : root.normalStateFont
                color: root.contentColor
                text: root.title

                Behavior on color { MotionColor {} }

                width: Math.max(textMetricsNormal.advanceWidth, textMetricsSelected.advanceWidth)

                visible: !root.iconOnly
            }
        }
    }

    indicator: Item {}

    states: [
        State {
            name: "HOVERED"
            when: root.hovered && !root.checked && !root.pressed

            PropertyChanges {
                target: backgroundRect
                opacity: ui.theme.buttonOpacityHover
            }
        },

        State {
            name: "PRESSED"
            when: root.pressed && !root.checked

            PropertyChanges {
                target: backgroundRect
                opacity: ui.theme.buttonOpacityHit
            }
        }
    ]
}
