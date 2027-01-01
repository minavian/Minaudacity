/*
 * Audacity: A Digital Audio Editor
 */
// the exe, tiny on purpose. it puts the main window up, plays the first look in it and only then loads the app, which is the dll
// next to it. windows took half a second to read all of that before anything could show. the app's own window opens in the same
// place and is shown when this one is done.
// right after an update the setup is still up and grows into this window, so this one waits till that is done, see handover.h
#include <windows.h>
#include <dwmapi.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cwchar>
#include <iterator>
#include <memory>
#include <string>

#include "appshell/handover.h"
#include "appshell/startwindow.h"
#include "firstlook.h"
#include "place.h"

static constexpr float COMES_FOR = 0.12f, FILLS_FOR = 0.16f;

static HWND s_window = nullptr;
static HDC s_dc = nullptr;
static POINT s_place {};
static SIZE s_size {};
static std::unique_ptr<FirstLook> s_look;
static HWND s_setup = nullptr;
static POINT s_middle {};

static HANDLE s_up = nullptr;
static std::atomic<bool> s_closes = false;
static std::atomic<float> s_loaded = 0;

static bool present(float seen, const RECT* part)
{
    POINT from {};
    const BLENDFUNCTION blend { AC_SRC_OVER, 0, BYTE(seen * 255 + 0.5f), AC_SRC_ALPHA };
    const UPDATELAYEREDWINDOWINFO info { sizeof(UPDATELAYEREDWINDOWINFO), nullptr, &s_place, &s_size, s_dc, &from, 0, &blend, ULW_ALPHA,
                                         part };
    return UpdateLayeredWindowIndirect(s_window, &info);
}

// it's half there from the first moment on and comes up quickly
static float comes(float time)
{
    static const bool whole = !animated() || s_setup;
    if (whole) {
        return 1;
    }
    const float part = std::min(time / COMES_FOR, 1.0f);
    return 0.4f + 0.6f * part * (2 - part);
}

// the setup that opens the app says so, nobody after this one should hear it
static void askSetup()
{
    const std::wstring from = variable(handover::FROM);
    SetEnvironmentVariableW(handover::FROM, nullptr);
    unsigned long long window = 0;
    wchar_t name[32] {};
    if (swscanf_s(from.c_str(), L"%llu %ld %ld", &window, &s_middle.x, &s_middle.y) == 3
        && GetClassNameW(HWND(window), name, int(std::size(name))) && !wcscmp(name, handover::SETUP_CLASS)) {
        s_setup = HWND(window);
    }
}

static bool isArrived(const MSG& message)
{
    return message.message == handover::message() && message.wParam == handover::ARRIVED;
}

// it hears where this window will be and comes there, w/o it or when it takes too long the window just comes up
static bool meetSetup()
{
    const auto [x, y, radius] = s_look->place();
    handover::Place place { s_place.x, s_place.y, s_place.x + s_size.cx, s_place.y + s_size.cy, x, y, radius, 0 };
    COPYDATASTRUCT data { handover::PLACE, sizeof(place), &place };
    DWORD_PTR comes = 0;
    if (!SendMessageTimeoutW(s_setup, WM_COPYDATA, WPARAM(s_window), LPARAM(&data), SMTO_ABORTIFHUNG, 1500, &comes) || !comes) {
        return false;
    }
    const ULONGLONG end = GetTickCount64() + 3000;
    bool there = false;
    while (!there && !s_closes && IsWindow(s_setup) && GetTickCount64() < end) {
        MsgWaitForMultipleObjects(0, nullptr, FALSE, 50, QS_ALLINPUT);
        MSG message;
        while (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE)) {
            there = there || isArrived(message);
            DispatchMessageW(&message);
        }
    }
    return there;
}

static bool create()
{
    WNDCLASSW look {};
    look.lpfnWndProc = DefWindowProcW;
    look.hInstance = GetModuleHandleW(nullptr);
    look.hCursor = LoadCursorW(nullptr, IDC_APPSTARTING);
    look.lpszClassName = L"MinaudacityStart";
    RegisterClassW(&look);

    // never takes the focus, the app's own window gets it then
    s_window = CreateWindowExW(WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, look.lpszClassName, L"Minaudacity", WS_POPUP,
                               s_middle.x, s_middle.y, 0, 0, nullptr, nullptr, look.hInstance, nullptr);
    if (!s_window) {
        return false;
    }

    const UINT dpi = GetDpiForWindow(s_window);
    MONITORINFO screen { sizeof(MONITORINFO) };
    if (s_setup && !GetMonitorInfoW(MonitorFromPoint(s_middle, MONITOR_DEFAULTTONEAREST), &screen)) {
        s_setup = nullptr;
    }
    RECT& room = screen.rcWork;
    if (!s_setup) {
        SystemParametersInfoW(SPI_GETWORKAREA, 0, &room, 0);
        s_middle = { (room.left + room.right) / 2, (room.top + room.bottom) / 2 };
    }
    s_size = handover::usualSize(dpi, room);
    s_place = { std::clamp(s_middle.x - s_size.cx / 2, room.left, std::max(room.left, room.right - s_size.cx)),
                std::clamp(s_middle.y - s_size.cy / 2, room.top, std::max(room.top, room.bottom - s_size.cy)) };

    BITMAPINFO info { { sizeof(BITMAPINFOHEADER), s_size.cx, -s_size.cy, 1, 32, BI_RGB } };
    void* pixels = nullptr;
    s_dc = CreateCompatibleDC(nullptr);
    SelectObject(s_dc, CreateDIBSection(s_dc, &info, DIB_RGB_COLORS, &pixels, nullptr, 0));
    if (pixels) {
        s_look = std::make_unique<FirstLook>(static_cast<UINT32*>(pixels), s_size, float(dpi) / 96, __argc > 1);
    }
    // over the setup it's there at once, both look the same
    if (!pixels || !present(s_setup ? 1 : comes(0), nullptr)) {
        DestroyWindow(s_window);
        s_window = nullptr;
        return false;
    }
    return true;
}

static void show()
{
    // up over everything once, but it doesn't stay on top of what comes later
    SetWindowPos(s_window, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
    SetWindowPos(s_window, HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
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

// how much of the button is pink, so far as the app is loaded. it goes on a bit by itself between two steps, once the app
// is there it gets full while the words are still being written
class Filling
{
public:
    float next(float time)
    {
        const float loaded = s_loaded;
        if (loaded != m_loaded) {
            m_loaded = loaded;
            m_since = time;
        }
        const bool ready = loaded >= 1;
        // it came pink from the setup and stays like that. only when the app takes longer than the words it shows how far that is
        if (m_landed && (ready || time < s_look->done() + 0.4f)) {
            m_before = time;
            return m_full = 1;
        }
        const float goal = ready ? 1 : std::min(loaded + 0.2f * (1 - std::exp((m_since - time) / 0.5f)), 0.9f);
        const float takes = ready ? std::clamp((s_look->done() - time) / 5, FILLS_FOR / 5, 0.1f) : m_landed ? 0.25f : 0.1f;
        m_full = goal - (goal - m_full) * std::exp((m_before - time) / takes);
        m_before = time;
        return m_full;
    }

    void landed() { m_landed = true; }

private:
    bool m_landed = false;
    float m_full = 0, m_before = 0, m_loaded = 0, m_since = 0;
};

static DWORD WINAPI run(void*)
{
    SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL); // it does little, but stays smooth when all else is busy
    const bool there = create();
    if (there && !s_setup) {
        show();
        now();
    }
    SetEvent(s_up);
    if (!there) {
        return 0;
    }
    Filling filling;
    // the app loads meanwhile
    if (s_setup) {
        if (meetSetup() && s_look->plays()) {
            // the button is already where it belongs
            s_look->lands();
            s_look->paint(0, 1, s_look->moving(0, 0));
            present(1, nullptr);
            filling.landed();
        }
        show();
        now();
        DwmFlush();
        PostMessageW(s_setup, handover::message(), handover::TAKEN, 0);
    }

    Clock clock;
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
    askSetup();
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
    const auto start
        = module ? reinterpret_cast<int (*)(const au::appshell::StartWindow*)>(GetProcAddress(module, "minaudacity")) : nullptr;
    if (!start) {
        const std::wstring text = L"Minaudacity can't start, " + app + L" is missing or broken (" + std::to_wstring(GetLastError()) + L").";
        MessageBoxW(nullptr, text.c_str(), L"Minaudacity", MB_ICONERROR);
        return 1;
    }
    const au::appshell::StartWindow window { s_window, s_window && s_look->plays(), loaded, rest, close };
    return start(s_window ? &window : nullptr);
}
