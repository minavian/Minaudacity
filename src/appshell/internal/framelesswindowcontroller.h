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

#ifndef AU_APPSHELL_FRAMELESSWINDOWCONTROLLER_H
#define AU_APPSHELL_FRAMELESSWINDOWCONTROLLER_H

#include <QAbstractNativeEventFilter>
#include <QWindow>

#include <functional>

namespace au::appshell {
class FramelessWindowController : public QAbstractNativeEventFilter
{
public:
    virtual void init();

    QRect windowTitleBarMoveArea() const;
    void setWindowTitleBarMoveArea(const QRect& area);

    // round corners, in pixels at 100 %
    virtual void setRadius(double) {}

    // the window fades out to close, or it stays after all
    virtual void setLeaving(bool) {}

    // the size of the window to the pixel, in qt it's a whole number and off by a part of one w/ a scale like 125 %
    virtual QSizeF exactSize() const { return {}; }
    void onExactSizeChanged(const std::function<void()>& call) { m_exactSizeChanged = call; }

    // it lies at the side of the screen, next to other windows
    virtual bool isSnapped() const { return false; }
    void onSnappedChanged(const std::function<void()>& call) { m_snappedChanged = call; }

protected:
#ifdef MU_QT5_COMPAT
    bool nativeEventFilter(const QByteArray& eventType, void* message, long* result) override;
#else
    bool nativeEventFilter(const QByteArray& eventType, void* message, qintptr* result) override;
#endif

    std::function<void()> m_snappedChanged;
    std::function<void()> m_exactSizeChanged;

private:
    QRect m_windowTitleBarMoveArea;
};
}

#endif // AU_APPSHELL_FRAMELESSWINDOWCONTROLLER_H
