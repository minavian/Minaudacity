/*
 * Audacity: A Digital Audio Editor
 */
// the exe, tiny on purpose. it puts the loading screen up first and only then loads the app, which is the dll next to it,
// windows took half a second to read all of that before anything could show
#include <windows.h>
#include <d2d1.h>
#include <dwrite_1.h>
#include <wrl.h>

#include <cstdio>
#include <cstring>
#include <iterator>
#include <string>

#include "muse_framework_config.h"

#include "../../../starter.h"

using Microsoft::WRL::ComPtr;

#define WIDE_(text) L##text
#define WIDE(text) WIDE_(text)

#ifdef MUSE_APP_UNSTABLE
#define APP L"MinaudacityDevelopment"
#else
#define APP L"Minaudacity"
#endif

// same as in loadingscreenview.cpp, which draws it everywhere else
static constexpr int WIDTH = 800, HEIGHT = 380;
static constexpr float MARGIN = 44, NAME_BASELINE = 300, MESSAGE_BASELINE = 334, NAME_SIZE = 64, MESSAGE_SIZE = 12;
static constexpr UINT32 NAME_COLOR = 0xF4F3F0, MESSAGE_COLOR = 0xA3A19B;

static HWND s_window = nullptr;
static HANDLE s_up = nullptr;

static std::wstring variable(const wchar_t* name)
{
    wchar_t value[MAX_PATH] {};
    return GetEnvironmentVariableW(name, value, MAX_PATH) < MAX_PATH ? value : L"";
}

// the font and the word for loading, the app leaves them here for the next time
static void readTexts(std::wstring& font, std::wstring& message)
{
    const std::wstring path = variable(L"LOCALAPPDATA") + L"\\Minaudacity\\" APP L"\\" LOADING_TEXTS_FILE;
    const HANDLE file = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING, 0, nullptr);
    if (file == INVALID_HANDLE_VALUE) {
        return;
    }
    wchar_t text[512] {};
    DWORD size = 0;
    if (ReadFile(file, text, sizeof(text) - sizeof(wchar_t), &size, nullptr)) {
        const std::wstring all(text);
        const size_t end = all.find(L'\n');
        if (end != std::wstring::npos && end > 0 && end + 1 < all.size()) {
            font = all.substr(0, end);
            message = all.substr(end + 1);
        }
    }
    CloseHandle(file);
}

static float number(const std::string& tag, const char* name, float otherwise)
{
    const size_t at = tag.find(std::string(" ") + name + "=\"");
    return at == std::string::npos ? otherwise : float(atof(tag.c_str() + at + strlen(name) + 3));
}

static D2D1::ColorF fill(const std::string& tag)
{
    const size_t at = tag.find(" fill=\"#");
    return D2D1::ColorF(at == std::string::npos ? 0 : strtoul(tag.substr(at + 8, 6).c_str(), nullptr, 16), number(tag, "fill-opacity", 1));
}

static void drawText(ID2D1RenderTarget* target, IDWriteFactory* write, const wchar_t* font, float size, DWRITE_FONT_WEIGHT weight,
                     float spacing, UINT32 color, float x, float baseline, bool fromRight, const std::wstring& text)
{
    ComPtr<IDWriteTextFormat> format;
    ComPtr<IDWriteTextLayout> layout;
    if (FAILED(write->CreateTextFormat(font, nullptr, weight, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, size, L"", &format))
        || FAILED(write->CreateTextLayout(text.c_str(), UINT32(text.size()), format.Get(), WIDTH, HEIGHT, &layout))) {
        return;
    }
    layout->SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP);

    ComPtr<IDWriteTextLayout1> spaced;
    if (spacing != 1 && SUCCEEDED(layout.As(&spaced))) {
        for (UINT32 i = 0; i < text.size(); ++i) {
            DWRITE_CLUSTER_METRICS letters[32] {};
            UINT32 count = 0;
            if (SUCCEEDED(layout->GetClusterMetrics(letters, UINT32(std::size(letters)), &count)) && i < count) {
                spaced->SetCharacterSpacing(0, letters[i].width * (spacing - 1), 0, { i, 1 });
            }
        }
    }

    DWRITE_LINE_METRICS line {};
    DWRITE_TEXT_METRICS all {};
    UINT32 lines = 0;
    layout->GetLineMetrics(&line, 1, &lines);
    layout->GetMetrics(&all);

    ComPtr<ID2D1SolidColorBrush> brush;
    target->CreateSolidColorBrush(D2D1::ColorF(color), &brush);
    target->DrawTextLayout({ fromRight ? x - all.widthIncludingTrailingWhitespace : x, baseline - line.baseline }, layout.Get(), brush.Get());
}

static bool draw(HDC dc, SIZE size)
{
    ComPtr<ID2D1Factory> factory;
    ComPtr<IDWriteFactory> write;
    ComPtr<ID2D1DCRenderTarget> target;
    if (FAILED(D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, factory.GetAddressOf()))
        || FAILED(DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED, __uuidof(IDWriteFactory), &write))) {
        return false;
    }

    // the graphics card takes longer to wake up than the whole picture takes without it
    const auto look = D2D1::RenderTargetProperties(D2D1_RENDER_TARGET_TYPE_SOFTWARE,
                                                   D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED));
    const RECT all { 0, 0, size.cx, size.cy };
    if (FAILED(factory->CreateDCRenderTarget(&look, &target)) || FAILED(target->BindDC(dc, &all))) {
        return false;
    }

    target->BeginDraw();
    target->Clear(D2D1::ColorF(0, 0));
    target->SetTransform(D2D1::Matrix3x2F::Scale(float(size.cx) / WIDTH, float(size.cy) / HEIGHT));
    target->SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE);

    // w/o it the letters come out bolder than the app's
    ComPtr<IDWriteRenderingParams> plain;
    if (SUCCEEDED(write->CreateCustomRenderingParams(1, 0, 0, DWRITE_PIXEL_GEOMETRY_FLAT, DWRITE_RENDERING_MODE_DEFAULT, &plain))) {
        target->SetTextRenderingParams(plain.Get());
    }

    // the picture is only round rects, what cuts them off comes first in its own part
    const HRSRC found = FindResourceW(nullptr, L"LOADING", RT_RCDATA);
    std::string svg(static_cast<const char*>(LockResource(LoadResource(nullptr, found))), SizeofResource(nullptr, found));
    svg.erase(0, svg.find("</defs>"));
    for (size_t at = svg.find("<rect"); at != std::string::npos; at = svg.find("<rect", at + 1)) {
        const std::string tag = svg.substr(at, svg.find('>', at) - at);
        const float x = number(tag, "x", 0), y = number(tag, "y", 0), radius = number(tag, "rx", 0);
        ComPtr<ID2D1SolidColorBrush> brush;
        target->CreateSolidColorBrush(fill(tag), &brush);
        target->FillRoundedRectangle({ { x, y, x + number(tag, "width", 0), y + number(tag, "height", 0) }, radius, radius }, brush.Get());
    }

    NONCLIENTMETRICSW metrics { sizeof(NONCLIENTMETRICSW) };
    SystemParametersInfoW(SPI_GETNONCLIENTMETRICS, sizeof(metrics), &metrics, 0);
    std::wstring font = metrics.lfMessageFont.lfFaceName, message = L"Loading…";
    readTexts(font, message);

    drawText(target.Get(), write.Get(), font.c_str(), NAME_SIZE, DWRITE_FONT_WEIGHT_LIGHT, 0.96f, NAME_COLOR, MARGIN - 4, NAME_BASELINE, false,
             L"Minaudacity");
    drawText(target.Get(), write.Get(), font.c_str(), MESSAGE_SIZE, DWRITE_FONT_WEIGHT_NORMAL, 1, MESSAGE_COLOR, MARGIN, MESSAGE_BASELINE, false,
             L"Based on Audacity " WIDE(MUSE_APP_VERSION));
    drawText(target.Get(), write.Get(), font.c_str(), MESSAGE_SIZE, DWRITE_FONT_WEIGHT_NORMAL, 1, MESSAGE_COLOR, WIDTH - MARGIN, MESSAGE_BASELINE,
             true, message);
    return SUCCEEDED(target->EndDraw());
}

static LRESULT CALLBACK handle(HWND window, UINT message, WPARAM w, LPARAM l)
{
    if (message == WM_DESTROY) {
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProcW(window, message, w, l);
}

static bool show()
{
    WNDCLASSW look {};
    look.lpfnWndProc = handle;
    look.hInstance = GetModuleHandleW(nullptr);
    look.hCursor = LoadCursorW(nullptr, IDC_APPSTARTING);
    look.lpszClassName = L"MinaudacityLoading";
    RegisterClassW(&look);

    // never takes the focus, the app's own window gets it then
    s_window = CreateWindowExW(WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, look.lpszClassName, L"Minaudacity", WS_POPUP,
                               0, 0, 0, 0, nullptr, nullptr, look.hInstance, nullptr);
    if (!s_window) {
        return false;
    }

    const int dpi = int(GetDpiForWindow(s_window));
    SIZE size { MulDiv(WIDTH, dpi, 96), MulDiv(HEIGHT, dpi, 96) };
    BITMAPINFO info { { sizeof(BITMAPINFOHEADER), size.cx, -size.cy, 1, 32, BI_RGB } };
    void* pixels = nullptr;
    const HDC dc = CreateCompatibleDC(nullptr);
    const HBITMAP bitmap = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &pixels, nullptr, 0);
    const HGDIOBJ before = SelectObject(dc, bitmap);

    bool ok = draw(dc, size);
    if (ok) {
        POINT place { (GetSystemMetrics(SM_CXSCREEN) - size.cx) / 2, (GetSystemMetrics(SM_CYSCREEN) - size.cy) / 2 }, from {};
        BLENDFUNCTION blend { AC_SRC_OVER, 0, 255, AC_SRC_ALPHA };
        ok = UpdateLayeredWindow(s_window, nullptr, &place, &size, dc, &from, 0, &blend, ULW_ALPHA);
    }
    SelectObject(dc, before);
    DeleteObject(bitmap);
    DeleteDC(dc);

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

static DWORD WINAPI run(void*)
{
    const bool ok = show();
    SetEvent(s_up);
    MSG message;
    while (ok && GetMessageW(&message, nullptr, 0, 0) > 0) {
        DispatchMessageW(&message);
    }
    return 0;
}

static void closeLoading()
{
    PostMessageW(s_window, WM_CLOSE, 0, 0);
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
    const auto start = module ? reinterpret_cast<int (*)(void (*)())>(GetProcAddress(module, "minaudacity")) : nullptr;
    if (!start) {
        const std::wstring text = L"Minaudacity can't start, " + app + L" is missing or broken (" + std::to_wstring(GetLastError()) + L").";
        MessageBoxW(nullptr, text.c_str(), L"Minaudacity", MB_ICONERROR);
        return 1;
    }
    return start(s_window ? closeLoading : nullptr);
}
