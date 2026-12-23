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
import QtQuick.Layouts

import Muse.Ui
import Muse.UiComponents

StyledPopupView {
    id: root

    property alias title: titleLabel.text
    property alias description: descriptionLabel.text
    property string shortcut: ""

    contentWidth: Math.min(content.implicitWidth, 300 - margins * 2)
    contentHeight: content.implicitHeight

    x: root.parent.width / 2 - (contentWidth + padding * 2 + margins * 2) / 2
    y: root.parent.height

    padding: 6
    margins: 10

    background.color: ui.theme.accentColor
    background.radius: ui.theme.radiusSmall + 2

    openPolicies: PopupView.NoActivateFocus

    //! NOTE: No navigation needed for tooltip
    navigationSection: null

    ColumnLayout {
        id: content

        anchors.fill: parent
        spacing: 4

        RowLayout {
            id: row

            spacing: 12

            StyledTextLabel {
                id: titleLabel
                Layout.fillWidth: true

                font: ui.theme.bodyFont
                color: ui.theme.accentTextColor
                horizontalAlignment: Text.AlignLeft
                wrapMode: Text.WordWrap
            }

            StyledTextLabel {
                id: shortcutLabel

                text: root.shortcut
                color: ui.theme.accentTextColor
                horizontalAlignment: Text.AlignRight
                opacity: 0.6

                visible: Boolean(root.shortcut)
            }
        }

        StyledTextLabel {
            id: descriptionLabel
            Layout.fillWidth: true

            color: ui.theme.accentTextColor
            opacity: 0.72

            horizontalAlignment: Text.AlignLeft
            wrapMode: Text.Wrap

            visible: Boolean(root.description)
        }
    }
}
