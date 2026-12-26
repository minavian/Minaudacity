/*
 * Audacity: A Digital Audio Editor
 */
#pragma once

// between the app and its exe, see src/app/internal/platform/win/starter.cpp

// in the app's data folder, the page's ground, ink and picked colour like "#121211 #f4f3f0 #ffa9c6"
#define START_COLORS_FILE "start.txt"

namespace au::appshell {
// the main window w/ nothing in it, the exe has it up before the app is even loaded. empty when there is none
struct StartWindow {
    void* handle = nullptr;
    int (* leave)() = nullptr;    // clears what moves in it, says how many ms that takes
    void (* close)() = nullptr;
};
inline StartWindow startWindow;

// the browser takes the longest, so it wakes up while the rest of the app loads. stops by itself once the page is there
void warmUpWebView();
}
