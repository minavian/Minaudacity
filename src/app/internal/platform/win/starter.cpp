/*
 * Audacity: A Digital Audio Editor
 */
// the exe, tiny on purpose. it puts the main window up, plays the first look in it and only then loads the app, which is the dll
// next to it. windows took half a second to read all of that before anything could show. the app's own window opens in the same
// place and is shown when this one is done
#include <windows.h>
#include <dwmapi.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <iterator>
#include <memory>
#include <string>

#include "appshell/startwindow.h"
#include "firstlook.h"
#include "place.h"

// same as in AppWindow.qml and platform/win/Main.qml
static constexpr int WIDTH = 1150, HEIGHT = 800;
static constexpr float COMES_FOR = 0.12f, FILLS_FOR = 0.08f;

static HWND s_window = nullptr;
static HDC s_dc = nullptr;
static POINT s_place {};
static SIZE s_size {};
static std::unique_ptr<FirstLook> s_look;

static HANDLE s_up = nullptr;
static double s_landed = 0;
static std::atomic<bool> s_closes = false;
static std::atomic<float> s_loaded = 0;

static bool present(float seen, const RECT* part)
{
    POINT from {};
    const BLENDFUNCTION blend { AC_SRC_OVER, 0, BYTE(seen * 255 + 0.5f), AC_SRC_ALPHA };
    const UPDATELAYEREDWINDOWINFO info { sizeof(UPDATELAYEREDWINDOWINFO), nullptr, &s_place, &s_size, s_dc, &from, 0, &blend, ULW_ALPHA, part };
    return UpdateLayeredWindowIndirect(s_window, &info);
}

// it's half there from the first moment on and comes up quickly
static float comes(float time)
{
    const float part = std::min(time / COMES_FOR, 1.0f);
    return 0.4f + 0.6f * part * (2 - part);
}

static bool show()
{
    WNDCLASSW look {};
    look.lpfnWndProc = DefWindowProcW;
    look.hInstance = GetModuleHandleW(nullptr);
    look.hCursor = LoadCursorW(nullptr, IDC_APPSTARTING);
    look.lpszClassName = L"MinaudacityStart";
    RegisterClassW(&look);

    // never takes the focus, the app's own window gets it then
    s_window = CreateWindowExW(WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, look.lpszClassName, L"Minaudacity", WS_POPUP,
                               0, 0, 0, 0, nullptr, nullptr, look.hInstance, nullptr);
    if (!s_window) {
        return false;
    }

    // as big as qt makes the app's window, which counts a frame nobody sees, and never bigger than the screen
    const UINT dpi = GetDpiForWindow(s_window);
    RECT window { 0, 0, MulDiv(WIDTH, dpi, 96), MulDiv(HEIGHT, dpi, 96) }, screen {};
    AdjustWindowRectExForDpi(&window, WS_OVERLAPPEDWINDOW, FALSE, 0, dpi);
    SystemParametersInfoW(SPI_GETWORKAREA, 0, &screen, 0);
    const int gap = MulDiv(12, dpi, 96);
    s_size = { std::min(window.right - window.left, screen.right - screen.left - 2 * gap),
               std::min(window.bottom - window.top, screen.bottom - screen.top - 2 * gap) };
    s_place = { (screen.left + screen.right - s_size.cx) / 2, (screen.top + screen.bottom - s_size.cy) / 2 };

    BITMAPINFO info { { sizeof(BITMAPINFOHEADER), s_size.cx, -s_size.cy, 1, 32, BI_RGB } };
    void* pixels = nullptr;
    s_dc = CreateCompatibleDC(nullptr);
    SelectObject(s_dc, CreateDIBSection(s_dc, &info, DIB_RGB_COLORS, &pixels, nullptr, 0));
    if (pixels) {
        s_look = std::make_unique<FirstLook>(static_cast<UINT32*>(pixels), s_size, float(dpi) / 96, __argc > 1);
    }
    if (!pixels || !present(comes(0), nullptr)) {
        DestroyWindow(s_window);
        s_window = nullptr;
        return false;
    }
    // up over everything once, but it doesn't stay on top of what comes later
    SetWindowPos(s_window, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
    SetWindowPos(s_window, HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    return true;
}

// seconds since the first call
static float now()
{
    static const LONGLONG first = [] { LARGE_INTEGER count; QueryPerformanceCounter(&count); return count.QuadPart; }();
    LARGE_INTEGER count, second;
    QueryPerformanceCounter(&count);
    QueryPerformanceFrequency(&second);
    return float(double(count.QuadPart - first) / double(second.QuadPart));
}

// waits for the next picture of the screen and goes on in whole ones, so every step is as wide as the one before
// even when it woke up a bit late
class Clock
{
public:
    Clock()
    {
        DWM_TIMING_INFO info { sizeof(DWM_TIMING_INFO) };
        LARGE_INTEGER second;
        QueryPerformanceFrequency(&second);
        if (SUCCEEDED(DwmGetCompositionTimingInfo(nullptr, &info))) {
            m_length = float(double(info.qpcRefreshPeriod) / double(second.QuadPart));
        }
    }

    float next()
    {
        if (FAILED(DwmFlush())) {
            Sleep(8);
        }
        const float time = now(), went = time - m_last;
        m_last = time;
        if (m_length < 0.001f || m_length > 0.05f || went > 0.1f) {
            return m_time = std::max(time, m_time);
        }
        const float step = m_time + std::max(std::round(went / m_length), 1.0f) * m_length;
        return m_time = std::max(step + (time - step) * 0.05f, m_time);
    }

private:
    float m_length = 0, m_last = 0, m_time = 0;
};

// how much of the button is pink, so far as the app is loaded. it goes on a bit by itself between two steps and is
// full when the page takes over, that's when it can be pressed
class Filling
{
public:
    float next(float time)
    {
        const bool ready = s_loaded >= 1 && time > s_look->done() - FILLS_FOR;
        const float loaded = ready ? 1 : std::min(float(s_loaded), 0.97f);
        if (loaded != m_reached) {
            m_reached = loaded;
            m_since = time;
        }
        const float goal = ready ? 1 : std::min(loaded + 0.2f * (1 - std::exp((m_since - time) / 0.5f)), 0.97f);
        m_full = goal - (goal - m_full) * std::exp((m_before - time) / (ready ? 0.018f : 0.1f));
        m_before = time;
        return m_full = ready && m_full > 0.995f ? 1 : m_full;
    }

private:
    float m_full = 0, m_before = 0, m_reached = 0, m_since = 0;
};

static DWORD WINAPI run(void*)
{
    SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL); // it does little, but stays smooth when all else is busy
    if (!show()) {
        SetEvent(s_up);
        return 0;
    }
    now();
    if (s_look->plays()) {
        FILETIME file;
        GetSystemTimePreciseAsFileTime(&file);
        s_landed = double((ULONGLONG(file.dwHighDateTime) << 32 | file.dwLowDateTime) - 116444736000000000ULL) / 10000 + s_look->landed() * 1000;
    }
    SetEvent(s_up);

    Clock clock;
    Filling filling;
    float before = 0;
    while (!s_closes) {
        MSG message;
        while (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE)) {
            DispatchMessageW(&message);
        }
        if (!s_look->plays() && before > COMES_FOR) {
            WaitMessage(); // nothing moves, so it sleeps
            continue;
        }

        const float time = clock.next();
        if (s_look->plays()) {
            const FirstLook::Area area = s_look->moving(before, time);
            s_look->paint(time, filling.next(time), area);
            const RECT changed { area.left, area.top, area.right, area.low };
            present(comes(time), &changed);
        } else {
            present(comes(time), nullptr);
        }
        before = time;
    }
    DestroyWindow(s_window);
    return 0;
}

// ---- what the app can do w/ it

static void loaded(float part)
{
    s_loaded = part;
}

static int rest()
{
    return s_look->plays() ? int(std::max(FILLS_FOR, s_look->done() + 0.02f - now()) * 1000) : 0;
}

static void close()
{
    s_closes = true;
    PostMessageW(s_window, WM_NULL, 0, 0);
}

// a start w/ options is a check, a test or a second window, those come w/o it. so does one that only opens the window that's there already
static bool wanted()
{
    for (int i = 1; i < __argc; ++i) {
        if (__wargv[i][0] == L'-') {
            return false;
        }
    }
    return !variable(L"AU_ALLOW_MULTIPLE_PROCESSES").empty()
           || (!WaitNamedPipeW(L"\\\\.\\pipe\\" APP, 1) && GetLastError() == ERROR_FILE_NOT_FOUND);
}

int WINAPI wWinMain(HINSTANCE, HINSTANCE, LPWSTR, int)
{
    if (wanted()) {
        // waits for it, loading the app holds up new threads
        s_up = CreateEventW(nullptr, TRUE, FALSE, nullptr);
        if (const HANDLE thread = CreateThread(nullptr, 0, run, nullptr, 0, nullptr)) {
            WaitForSingleObject(s_up, 3000);
            CloseHandle(thread);
        }
    }

    wchar_t path[32768] {};
    GetModuleFileNameW(nullptr, path, DWORD(std::size(path)));
    std::wstring app(path);
    app = app.substr(0, app.find_last_of(L'\\') + 1) + WIDE(APP_FILE);

    HMODULE module = LoadLibraryW(app.c_str());
    // an update is still writing it, so it waits up to a minute instead of saying it's broken
    for (int i = 0; !module && GetLastError() == ERROR_SHARING_VIOLATION && i < 300; ++i) {
        Sleep(200);
        module = LoadLibraryW(app.c_str());
    }
    const auto start = module ? reinterpret_cast<int (*)(const au::appshell::StartWindow*)>(GetProcAddress(module, "minaudacity")) : nullptr;
    if (!start) {
        const std::wstring text = L"Minaudacity can't start, " + app + L" is missing or broken (" + std::to_wstring(GetLastError()) + L").";
        MessageBoxW(nullptr, text.c_str(), L"Minaudacity", MB_ICONERROR);
        return 1;
    }
    const au::appshell::StartWindow window { s_window, s_landed, loaded, rest, close };
    return start(s_window ? &window : nullptr);
}
