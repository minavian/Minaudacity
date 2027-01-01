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

#include "framelesswindowmodel.h"

#include <QWindow>
#if defined(Q_OS_LINUX)
#include <QGuiApplication>
#include <qguiapplication_platform.h>
#include <xcb/xcb.h>
#include <cstdlib>
#endif

#include "startwindow.h"

#ifdef Q_OS_WIN
#include "internal/platform/win/winframelesswindowcontroller.h"
#else
#include "internal/framelesswindowcontroller.h"
#endif

using namespace au::appshell;

FramelessWindowModel::FramelessWindowModel(QObject* parent)
    : QObject(parent)
{
#ifdef Q_OS_WIN
    m_controller = new WinFramelessWindowController(this);
#else
    m_controller = new FramelessWindowController();
#endif
    m_controller->onExactSizeChanged([this]() { emit exactSizeChanged(); });
    m_controller->onSnappedChanged([this]() { emit snappedChanged(); });
}

FramelessWindowModel::~FramelessWindowModel()
{
    delete m_controller;
}

void FramelessWindowModel::init()
{
    m_controller->init();
}

void FramelessWindowModel::setLeaving(bool leaving)
{
    m_controller->setLeaving(leaving);
}

QRect FramelessWindowModel::titleBarMoveArea() const
{
    return m_controller->windowTitleBarMoveArea();
}

void FramelessWindowModel::setTitleBarMoveArea(const QRect& area)
{
    if (titleBarMoveArea() == area) {
        return;
    }

    m_controller->setWindowTitleBarMoveArea(area);
    emit titleBarMoveAreaChanged(area);
}

double FramelessWindowModel::radius() const
{
    return m_radius;
}

void FramelessWindowModel::setRadius(double radius)
{
    if (m_radius == radius) {
        return;
    }

    m_radius = radius;
    m_controller->setRadius(radius);
    emit radiusChanged();
}

QSizeF FramelessWindowModel::exactSize() const
{
    return m_controller->exactSize();
}

bool FramelessWindowModel::startWindow() const
{
    return au::appshell::startWindow.handle;
}

bool FramelessWindowModel::snapped() const
{
    return m_controller->isSnapped();
}

bool FramelessWindowModel::composited() const
{
#if defined(Q_OS_LINUX)
    if (QGuiApplication::platformName() == "xcb") {
        auto* app = qGuiApp->nativeInterface<QNativeInterface::QX11Application>();
        if (!app || !app->connection()) {
            return false;
        }
        xcb_connection_t* connection = app->connection();
        const QByteArray atomName = QByteArrayLiteral("_NET_WM_CM_S0");
        xcb_intern_atom_reply_t* atom = xcb_intern_atom_reply(
            connection, xcb_intern_atom(connection, 0, uint16_t(atomName.size()), atomName.constData()), nullptr);
        if (!atom) {
            return false;
        }
        xcb_get_selection_owner_reply_t* owner = xcb_get_selection_owner_reply(
            connection, xcb_get_selection_owner(connection, atom->atom), nullptr);
        const bool result = owner && owner->owner != XCB_NONE;
        std::free(owner);
        std::free(atom);
        return result;
    }
    return QGuiApplication::platformName() != "offscreen";
#else
    return true;
#endif
}
