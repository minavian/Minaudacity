/*
 * Audacity: A Digital Audio Editor
 */
#pragma once

#include <windows.h>

#include <string>

#include "muse_framework_config.h"

// where the app keeps its things, the exe looks there before the app is loaded
#define WIDE_(text) L##text
#define WIDE(text) WIDE_(text)

#ifdef MUSE_APP_UNSTABLE
#define APP L"MinaudacityDevelopment"
#else
#define APP L"Minaudacity"
#endif

inline std::wstring variable(const wchar_t* name)
{
    wchar_t value[MAX_PATH] {};
    return GetEnvironmentVariableW(name, value, MAX_PATH) < MAX_PATH ? value : L"";
}

inline std::wstring dataFolder()
{
    return variable(L"LOCALAPPDATA") + L"\\Minaudacity\\" APP L"\\";
}

inline std::wstring setting(const wchar_t* group, const wchar_t* name, const wchar_t* usual)
{
    wchar_t value[128] {};
    GetPrivateProfileStringW(group, name, usual, value, 128, (variable(L"APPDATA") + L"\\Minaudacity\\" APP L".ini").c_str());
    return value;
}

// animations are on unless they are turned off in the preferences, windows' own switch doesn't count
inline bool animated()
{
    return setting(L"ui", L"application\\reducedMotion", L"false") != L"true";
}
