/*
 * Audacity: A Digital Audio Editor
 */
// the exe, tiny on purpose. it puts the main window up, still empty, and only then loads the app, which is the dll next to it.
// windows took half a second to read all of that before anything could show. the app's own window opens in the same place
#include <windows.h>
#include <dwmapi.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <iterator>
#include <string>

#include "appshell/startwindow.h"
#include "muse_framework_config.h"

#define WIDE_(text) L##text
#define WIDE(text) WIDE_(text)

#ifdef MUSE_APP_UNSTABLE
#define APP L"MinaudacityDevelopment"
#else
#define APP L"Minaudacity"
#endif

// same as in AppWindow.qml and platform/win/Main.qml
static constexpr int WIDTH = 1150, HEIGHT = 800, ROUND = 36;
static constexpr float COMES_FOR = 0.12f, LEAVES_FOR = 0.2f;
// most computers have the page by then, only the slow ones get something to look at
static constexpr float BARS_AFTER = 1.6f;
static constexpr int BARS = 25;
static constexpr float PITCH = 22, THICK = 10, TALL = 150;

struct Color {
    float r, g, b;
};

static HWND s_window = nullptr;
static HANDLE s_up = nullptr;
static std::atomic<bool> s_leaves = false, s_closes = false, s_moves = false;

// light like the app when it's new, till the app has said something else
static Color s_ground { 238, 236, 231 }, s_ink { 22, 22, 21 }, s_picked { 255, 169, 198 };

static HDC s_dc = nullptr;
static UINT32* s_pixels = nullptr;
static POINT s_place {};
static SIZE s_size {};
static float s_scale = 1;

static std::wstring variable(const wchar_t* name)
{
    wchar_t value[MAX_PATH] {};
    return GetEnvironmentVariableW(name, value, MAX_PATH) < MAX_PATH ? value : L"";
}

// light or dark and the picked colour, the app leaves them here for the next time
static void readColors()
{
    const std::wstring path = variable(L"LOCALAPPDATA") + L"\\Minaudacity\\" APP L"\\" WIDE(START_COLORS_FILE);
    const HANDLE file = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING, 0, nullptr);
    if (file == INVALID_HANDLE_VALUE) {
        // nothing kept yet at the first start after an update, dark or light is in the settings too
        wchar_t theme[32] {};
        const std::wstring settings = variable(L"APPDATA") + L"\\Minaudacity\\" APP L".ini";
        GetPrivateProfileStringW(L"ui", L"application\\currentThemeCode", L"", theme, 32, settings.c_str());
        if (wcsstr(theme, L"dark") || wcsstr(theme, L"black")) {
            s_ground = { 18, 18, 17 };
            s_ink = { 244, 243, 240 };
        }
        return;
    }
    char text[64] {};
    DWORD size = 0;
    ReadFile(file, text, sizeof(text) - 1, &size, nullptr);
    CloseHandle(file);
    if (size != 23) { // not whole
        return;
    }
    int i = 0;
    for (Color* color : { &s_ground, &s_ink, &s_picked }) {
        const unsigned long all = strtoul(text + i * 8 + 1, nullptr, 16);
        *color = { float(all >> 16 & 255), float(all >> 8 & 255), float(all & 255) };
        ++i;
    }
}

static Color mix(const Color& a, const Color& b, float part)
{
    return { a.r + (b.r - a.r) * part, a.g + (b.g - a.g) * part, a.b + (b.b - a.b) * part };
}

static UINT32 pixel(const Color& c, float seen = 1)
{
    return UINT32(255 * seen + 0.5f) << 24 | UINT32(c.r * seen + 0.5f) << 16 | UINT32(c.g * seen + 0.5f) << 8 | UINT32(c.b * seen + 0.5f);
}

static float inside(float distance)
{
    return std::clamp(0.5f - distance, 0.0f, 1.0f);
}

// the shape of the window w/ its thin line, like html::before in the page's style.css
static void drawWindow()
{
    const float radius = ROUND * s_scale, line = std::floor(s_scale), width = float(s_size.cx), height = float(s_size.cy);
    const Color edge = mix(s_ground, s_ink, 0.09f);
    const UINT32 ground = pixel(s_ground);
    const int corner = int(std::ceil(radius)) + 1;

    for (int y = 0; y < s_size.cy; ++y) {
        UINT32* row = s_pixels + y * s_size.cx;
        const bool ends = y < corner || y >= s_size.cy - corner;
        for (int x = 0; x < s_size.cx; ++x) {
            if (x == (ends ? corner : int(line) + 1) && y > line && y < height - line - 1) {
                const int to = s_size.cx - x;
                std::fill(row + x, row + to, ground);
                x = to;
            }
            const float dx = std::abs(x + 0.5f - width / 2) - width / 2 + radius, dy = std::abs(y + 0.5f - height / 2) - height / 2 + radius;
            const float out = std::hypot(std::max(dx, 0.0f), std::max(dy, 0.0f)) + std::min(std::max(dx, dy), 0.0f) - radius;
            row[x] = pixel(mix(edge, s_ground, inside(out + line)), inside(out));
        }
    }
}

// where the bars are, only that part changes
static RECT barsPlace()
{
    const long halfWidth = long(((BARS - 1) * PITCH + THICK) / 2 * s_scale) + 3, halfHeight = long(TALL * 0.56f * s_scale) + 3;
    return { s_size.cx / 2 - halfWidth, s_size.cy / 2 - halfHeight, s_size.cx / 2 + halfWidth, s_size.cy / 2 + halfHeight };
}

// a sound that plays, time is since they came and left how much of them is there while they leave, 1 is all.
// calm and w/o an end, a slow computer may look at it for long
static void drawBars(float time, float left)
{
    static constexpr float TURN = 6.2831853f;
    const RECT place = barsPlace();
    const UINT32 ground = pixel(s_ground);
    for (long y = place.top; y < place.bottom; ++y) {
        std::fill(s_pixels + y * s_size.cx + place.left, s_pixels + y * s_size.cx + place.right, ground);
    }

    // the picked colour runs through like the line while it plays, out on the right and in again on the left
    const float head = std::fmod(std::max(time - 0.3f, 0.0f) / 2.8f, 1.0f) * (BARS + 5) - 3;
    const float radius = THICK / 2 * s_scale, middle = s_size.cy / 2.0f;

    for (int i = 0; i < BARS; ++i) {
        const float n = float(i), away = std::abs(n - (BARS - 1) / 2.0f), since = std::max(time - away * 0.03f, 0.0f);
        const float tall = 16 + (TALL - 16) * std::exp(-away * away / 40) * (0.42f + 0.58f * std::abs(std::sin(n * 1.25f + 0.6f)));
        const float grown = (1 - std::exp(-8 * since) * std::cos(5 * since)) * left, seen = std::min(since / 0.3f, 1.0f) * left;
        const float played = std::exp(-(n - head) * (n - head) / 0.9f);

        float loud = 0.76f + 0.17f * std::sin(TURN * time / 2.4f - n * 0.5f) + 0.07f * std::sin(TURN * time / 1.7f - n * 1.3f + 1);
        loud += (1.05f - loud) * played;

        const float x0 = s_size.cx / 2.0f + (n - (BARS - 1) / 2.0f) * PITCH * s_scale;
        const float reach = std::max(tall / 2 * s_scale * std::min(loud * grown, 1.08f) - radius, 0.0f);
        const Color own = mix(s_ground, s_ink, 0.14f + 0.44f * std::exp(-away * away / 50));
        const Color color = mix(s_ground, mix(own, s_picked, played), seen);

        for (int y = int(middle - reach - radius) - 1; y <= int(middle + reach + radius) + 1; ++y) {
            const float dy = std::max(std::abs(y + 0.5f - middle) - reach, 0.0f);
            for (int x = int(x0 - radius) - 1; x <= int(x0 + radius) + 1; ++x) {
                const float dx = x + 0.5f - x0;
                s_pixels[y * s_size.cx + x] = pixel(mix(s_ground, color, inside(std::sqrt(dx * dx + dy * dy) - radius)));
            }
        }
    }
}

static bool present(float seen, const RECT* part)
{
    POINT from {};
    const BLENDFUNCTION blend { AC_SRC_OVER, 0, BYTE(seen * 255 + 0.5f), AC_SRC_ALPHA };
    const UPDATELAYEREDWINDOWINFO info { sizeof(UPDATELAYEREDWINDOWINFO), nullptr, &s_place, &s_size, s_dc, &from, 0, &blend, ULW_ALPHA, part };
    return UpdateLayeredWindowIndirect(s_window, &info);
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
    s_scale = float(dpi) / 96;
    s_size = { std::min(window.right - window.left, screen.right - screen.left - 2 * gap),
               std::min(window.bottom - window.top, screen.bottom - screen.top - 2 * gap) };
    s_place = { (screen.left + screen.right - s_size.cx) / 2, (screen.top + screen.bottom - s_size.cy) / 2 };

    BITMAPINFO info { { sizeof(BITMAPINFOHEADER), s_size.cx, -s_size.cy, 1, 32, BI_RGB } };
    void* pixels = nullptr;
    s_dc = CreateCompatibleDC(nullptr);
    SelectObject(s_dc, CreateDIBSection(s_dc, &info, DIB_RGB_COLORS, &pixels, nullptr, 0));
    s_pixels = static_cast<UINT32*>(pixels);

    bool ok = pixels;
    if (ok) {
        readColors();
        drawWindow();
        ok = present(0.4f, nullptr);
    }
    if (ok) {
        // up over everything once, but it doesn't stay on top of what comes later
        SetWindowPos(s_window, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
        SetWindowPos(s_window, HWND_NOTOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
    } else {
        DestroyWindow(s_window);
        s_window = nullptr;
    }
    return ok;
}

static float now()
{
    static LARGE_INTEGER first {}, second {};
    LARGE_INTEGER count;
    QueryPerformanceCounter(&count);
    if (!second.QuadPart) {
        QueryPerformanceFrequency(&second);
        first = count;
    }
    return float(double(count.QuadPart - first.QuadPart) / double(second.QuadPart));
}

static DWORD WINAPI run(void*)
{
    SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_ABOVE_NORMAL); // it does little, but stays smooth when all else is busy
    const bool ok = show();
    SetEvent(s_up);
    if (!ok) {
        return 0;
    }

    const RECT place = barsPlace();
    float seen = 0.4f, leaves = 0;
    while (!s_closes) {
        MSG message;
        while (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE)) {
            DispatchMessageW(&message);
        }

        const float time = now();
        if (seen < 1) {
            const float part = std::min(time / COMES_FOR, 1.0f);
            seen = 0.4f + 0.6f * part * (2 - part);
            present(seen, nullptr);
        } else if (s_moves || (time > BARS_AFTER && !s_leaves)) {
            s_moves = true;
            if (s_leaves && !leaves) {
                leaves = time;
            }
            const float part = leaves ? std::min((time - leaves) / LEAVES_FOR, 1.0f) : 0;
            drawBars(time - BARS_AFTER, 1 - part * part * (3 - 2 * part));
            present(1, &place);
            s_moves = part < 1;
        } else {
            // nothing moves, so it sleeps
            MsgWaitForMultipleObjects(0, nullptr, FALSE, s_leaves ? INFINITE : DWORD(std::max(BARS_AFTER - time, 0.0f) * 1000) + 1, QS_ALLINPUT);
            continue;
        }
        if (FAILED(DwmFlush())) {
            Sleep(8);
        }
    }
    DestroyWindow(s_window);
    return 0;
}

static int leave()
{
    s_leaves = true;
    PostMessageW(s_window, WM_NULL, 0, 0);
    return s_moves ? int(LEAVES_FOR * 1000) + 30 : 0;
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

    const HMODULE module = LoadLibraryW(app.c_str());
    const auto start = module ? reinterpret_cast<int (*)(const au::appshell::StartWindow*)>(GetProcAddress(module, "minaudacity")) : nullptr;
    if (!start) {
        const std::wstring text = L"Minaudacity can't start, " + app + L" is missing or broken (" + std::to_wstring(GetLastError()) + L").";
        MessageBoxW(nullptr, text.c_str(), L"Minaudacity", MB_ICONERROR);
        return 1;
    }
    const au::appshell::StartWindow window { s_window, leave, close };
    return start(s_window ? &window : nullptr);
}
