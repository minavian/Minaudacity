/*
 * Audacity: A Digital Audio Editor
 */
#pragma once

// between the app and its exe, see src/app/internal/platform/win/starter.cpp

// in the app's data folder, what the first look needs. the page's ground, ink and picked colour like "#121211 #f4f4f4 #ffa9c6",
// then where the words and the button stand and a line break, then the words as a picture, a byte each. only the colours when it isn't simple mode
#define START_FILE "start.dat"

namespace au::appshell {
// the main window, the exe has it up and plays the first look in it before the app is even loaded. empty when there is none
struct StartWindow {
    void* handle = nullptr;
    bool plays = false;                       // it writes the words, so the page doesn't do it again
    void (* loaded)(float part) = nullptr;    // how far the app is, the record button fills up w/ it
    int (* rest)() = nullptr;                 // ms till all of it is played, the page only takes over what stands still
    void (* close)() = nullptr;
};
inline StartWindow startWindow;

// the browser takes the longest, so it wakes up while the rest of the app loads. stops by itself once the page is there
void warmUpWebView();
#if defined(Q_OS_LINUX) || defined(Q_OS_FREEBSD)
void prepareWebEngine();
#endif
}
