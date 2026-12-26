/*
 * Audacity: A Digital Audio Editor
 */
#pragma once

// between the app and its exe, see internal/platform/win/starter.cpp

// in the app's data folder, utf-16, first line the font, second line the word for loading
#define LOADING_TEXTS_FILE L"loading.txt"

namespace au::app {
// takes the exe's loading screen away, empty when the exe shows none
inline void (*closeLoadingScreen)() = nullptr;
}
