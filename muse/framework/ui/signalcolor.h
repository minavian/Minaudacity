/*
 * Audacity: A Digital Audio Editor
 */
#pragma once

#include <QColor>

#include "global/settings.h"

namespace muse::ui {
//! NOTE the one colour of the interface, pastel, there is no darker one of it
struct SignalColor {
    const char* name = nullptr;
    const char* pastel = nullptr;
};

inline constexpr SignalColor SIGNAL_COLORS[] {
    { "pink", "#FFA9C6" },
    { "blue", "#A9CFFF" },
    { "lilac", "#CFBBFF" },
    { "mint", "#A6E5CB" },
};

inline const Settings::Key SIGNAL_COLOR_KEY("ui", "ui/application/signalColor");

inline const SignalColor& pickedSignal()
{
    const std::string name = settings()->value(SIGNAL_COLOR_KEY).toString();
    for (const SignalColor& color : SIGNAL_COLORS) {
        if (name == color.name) {
            return color;
        }
    }
    return SIGNAL_COLORS[0];
}

inline QColor pickedSignalColor()
{
    return QColor(pickedSignal().pastel);
}
}
