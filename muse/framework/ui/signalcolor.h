/*
 * Audacity: A Digital Audio Editor
 */
#pragma once

#include <QColor>

#include "global/settings.h"

namespace muse::ui {
//! NOTE the one colour of the interface, pastel, w/ a deeper cut for thin lines on a light ground
struct SignalColor {
    const char* name = nullptr;
    const char* pastel = nullptr;
    const char* deep = nullptr;
};

inline constexpr SignalColor SIGNAL_COLORS[] {
    { "pink", "#FFA9C6", "#E26A95" },
    { "blue", "#A9CFFF", "#4F93DB" },
    { "lilac", "#CFBBFF", "#9377DE" },
    { "mint", "#A6E5CB", "#35A27C" },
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

inline QColor pickedSignalColor(bool dark)
{
    return QColor(dark ? pickedSignal().pastel : pickedSignal().deep);
}
}
