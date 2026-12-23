/*
 * SPDX-License-Identifier: GPL-3.0-only
 * MuseScore-CLA-applies
 *
 * MuseScore Studio
 * Music Composition & Notation
 *
 * Copyright (C) 2024 MuseScore Limited and others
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

// small dot, says there's a menu behind this button
Rectangle {
    property color fillColor: ui.theme.fontPrimaryColor

    width: 3
    height: 3
    radius: 1.5

    color: fillColor
    opacity: 0.7

    anchors.bottomMargin: 4
    anchors.horizontalCenter: parent.horizontalCenter
    anchors.bottom: parent.bottom
}
