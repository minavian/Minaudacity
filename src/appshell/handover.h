/*
 * Audacity: A Digital Audio Editor
 */
#pragma once

// what the app that is updated, the setup and the first window of the new app tell each other, so it's one window for whoever looks.
// see appupdate.cpp, the installer's screen.cpp and starter.cpp
// Owner: Mina Vian. GPL-3.0, like the rest
#include <windows.h>

namespace handover {
// a registered message, wParam is one of these. versions that don't know it answer 0
inline UINT message()
{
    static const UINT id = RegisterWindowMessageW(L"MinaudacityHandover");
    return id;
}

enum Tell : WPARAM {
    // the setup asks the app
    ASKS = 1,       // how it is there, the answer is made of the ones below
    WAITS,          // it's up but nobody sees it yet, lParam is its window. 0 when nobody wants it anymore
    COVERS,         // it lies over the whole window, so that one can go

    // the app tells the setup
    STAYS = 11,     // it didn't get saved, or somebody changed their mind
    NOT_NOW,        // no update after all

    // the setup and the first window of the new app
    ARRIVED = 21,   // the setup is as big and as empty as that window, right where it comes up
    TAKEN           // the window is up over it
};

enum Answer : LRESULT {
    KNOWS = 1,      // it understands all of this
    UNSAVED = 2,
    NAMELESS = 4,   // never saved, so it needs a place
    RECORDS = 8,
    BUSY = 16       // a page or a question is open there
};

// WM_COPYDATA, dwData
constexpr ULONG_PTR PLACE = 0x4d696e61, WISH = 0x4d696e62;

// where a window of the app is on the screen, all in pixels. x, y and radius are its record button, or a height and no radius
// where the first look draws its line. seen from the window's corner
struct Place {
    LONG left, top, right, bottom;
    float x, y, radius, round;
};

// the app should go. what happens to the things that aren't saved, and where they go when they have no name yet
enum Keep : DWORD { NOTHING_TO_KEEP, SAVE, FORGET };
struct Wish {
    DWORD keep;
    wchar_t path[1024];
};

// the setup's window and the middle of the new one, "123456 1280 720", for the exe of the new app
constexpr wchar_t FROM[] = L"MINAUDACITY_FROM";
constexpr wchar_t SETUP_CLASS[] = L"MinaudacitySetup";

// how big the window of a new app is, the same as in AppWindow.qml and platform/win/Main.qml. qt counts a frame nobody sees,
// and it's never bigger than the screen
inline SIZE usualSize(UINT dpi, const RECT& screen)
{
    RECT window { 0, 0, MulDiv(1150, dpi, 96), MulDiv(800, dpi, 96) };
    AdjustWindowRectExForDpi(&window, WS_OVERLAPPEDWINDOW, FALSE, 0, dpi);
    const LONG gap = 2 * MulDiv(12, dpi, 96), wide = screen.right - screen.left - gap, high = screen.bottom - screen.top - gap;
    const LONG w = window.right - window.left, h = window.bottom - window.top;
    return { w < wide ? w : wide, h < high ? h : high };
}
}
