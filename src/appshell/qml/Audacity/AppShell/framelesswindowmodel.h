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

#ifndef AU_APPSHELL_FREMELESSWINDOWMODEL_H
#define AU_APPSHELL_FREMELESSWINDOWMODEL_H

#include <QObject>
#include <QtQml/qqmlregistration.h>

class QWindow;

namespace au::appshell {
class FramelessWindowController;
class FramelessWindowModel : public QObject
{
    Q_OBJECT
    QML_ELEMENT

    Q_PROPERTY(QRect titleBarMoveArea READ titleBarMoveArea WRITE setTitleBarMoveArea NOTIFY titleBarMoveAreaChanged)
    Q_PROPERTY(double radius READ radius WRITE setRadius NOTIFY radiusChanged)
    Q_PROPERTY(QSizeF exactSize READ exactSize NOTIFY exactSizeChanged)
    Q_PROPERTY(bool snapped READ snapped NOTIFY snappedChanged)
    Q_PROPERTY(bool composited READ composited CONSTANT)
    //! the exe has an empty window up behind this one
    Q_PROPERTY(bool startWindow READ startWindow CONSTANT)

public:
    explicit FramelessWindowModel(QObject* parent = nullptr);
    ~FramelessWindowModel();

    Q_INVOKABLE void init();
    Q_INVOKABLE void setLeaving(bool leaving);

    QRect titleBarMoveArea() const;

    double radius() const;
    void setRadius(double radius);

    QSizeF exactSize() const;
    bool snapped() const;
    bool composited() const;
    bool startWindow() const;

public slots:
    void setTitleBarMoveArea(const QRect& area);

signals:
    void titleBarMoveAreaChanged(QRect titleBarMoveArea);
    void radiusChanged();
    void exactSizeChanged();
    void snappedChanged();

private:
    FramelessWindowController* m_controller = nullptr;
    double m_radius = 0.0;
};
}

#endif // AU_APPSHELL_FREMELESSWINDOWMODEL_H
