/*
 * SPDX-License-Identifier: GPL-3.0-only
 * MuseScore-CLA-applies
 *
 * MuseScore
 * Music Composition & Notation
 *
 * Copyright (C) 2022 MuseScore BVBA and others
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

#include "loadingscreenview.h"

#include <QApplication>
#include <QPainter>
#include <QScreen>
#include <QSvgRenderer>

#include "translation.h"

using namespace au::appshell;
using namespace muse;

static const QString imagePath(":/resources/LoadingScreen.svg");

static constexpr QSize loadingScreenSize(800, 380);

static const QColor nameColor("#F4F3F0");
static const QColor messageColor("#A3A19B");

static const QString appName("Minaudacity");
static constexpr int nameFontSize = 64;

static constexpr qreal marginX = 44.0;
static constexpr qreal nameBaseline = 300.0;
static constexpr qreal messageBaseline = 334.0;

LoadingScreenView::LoadingScreenView(const muse::modularity::ContextPtr& ctx, QWidget* parent)
    : QWidget(parent), muse::Contextable(ctx),
    m_backgroundRenderer(new QSvgRenderer(imagePath, this))
{
    setAttribute(Qt::WA_TranslucentBackground);
    resize(loadingScreenSize);

    m_message = qtrc("appshell", "Loading…\u200e");
}

bool LoadingScreenView::event(QEvent* event)
{
    if (event->type() == QEvent::Paint) {
        QPainter painter(this);
        painter.setLayoutDirection(layoutDirection());
        draw(&painter);
    }

    return QWidget::event(event);
}

void LoadingScreenView::draw(QPainter* painter)
{
    painter->setRenderHints(QPainter::Antialiasing | QPainter::TextAntialiasing | QPainter::SmoothPixmapTransform);

    // Draw background
    m_backgroundRenderer->render(painter);

    // Draw name
    QFont font(QString::fromStdString(uiConfiguration()->fontFamily()));
    font.setPixelSize(nameFontSize);
    font.setWeight(QFont::Light);
    font.setLetterSpacing(QFont::PercentageSpacing, 96);

    painter->setFont(font);
    painter->setPen(nameColor);
    painter->drawText(QPointF(marginX - 4, nameBaseline), appName);

    // Draw what it's based on, then the loading message on the far side
    font.setPixelSize(uiConfiguration()->fontSize());
    font.setWeight(QFont::Normal);
    font.setLetterSpacing(QFont::PercentageSpacing, 100);

    painter->setFont(font);
    painter->setPen(messageColor);

    const QString version = application()->version().toString();
    painter->drawText(QPointF(marginX, messageBaseline), qtrc("appshell", "Based on Audacity %1").arg(version));

    const qreal messageWidth = QFontMetricsF(font).horizontalAdvance(m_message);
    painter->drawText(QPointF(loadingScreenSize.width() - marginX - messageWidth, messageBaseline), m_message);
}
