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

TabBar {
    id: root

    spacing: 28

    // one line for the whole bar, slides to the current tab
    // kept in a property, a plain child would count as a tab
    property Rectangle currentLine: Rectangle {
        readonly property Item target: root.currentItem

        parent: root.contentItem.contentItem ?? root.contentItem
        visible: Boolean(target)

        x: target ? target.x : 0
        y: parent.height - height
        width: target ? target.width : 0
        height: 2
        radius: 1

        color: ui.theme.accentColor

        Behavior on x { MotionNumber {} }
        Behavior on width { MotionNumber {} }
    }

    background: Item {
        implicitHeight: 36
    }

    function focusOnTab(index) {
        let item = itemAt(index)
        if (item && item.navigation) {
            item.navigation.requestActive()
        }
    }

    function focusOnCurrentTab() {
        focusOnTab(currentIndex)
    }
}
