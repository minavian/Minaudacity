/*
 * Audacity: A Digital Audio Editor
 */
// the exe, tiny on purpose. it puts the main window up, plays the first look in it and only then loads the app, which is the dll
// next to it. windows took half a second to read all of that before anything could show. the app's own window opens in the same
// place and is shown when this one is done
#include <windows.h>
#include <d2d1.h>
#include <dwmapi.h>
#include <dwrite_1.h>
#include <wrl.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <iterator>
#include <sstream>
#include <string>
#include <vector>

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
static constexpr float COMES_FOR = 0.12f;

struct Color {
    float r, g, b;
};

static HWND s_window = nullptr;
static HANDLE s_up = nullptr;
static std::atomic<bool> s_closes = false;
static std::atomic<float> s_loaded = 0;
static double s_started = 0;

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

// one of the two lines, cut into upright strokes like in hush.js
struct Row {
    float base, end, mid;
    int top, low;
    struct Run {
        float a, b, off;
    };
    std::vector<std::vector<Run> > runs;
    std::vector<float> ink, near_, wide, line, down;
};

// the sentence, everything in pixels and the heights from the top of its strip
struct Words {
    int width = 0, height = 0, top = 0;
    float scale = 1, size = 0, y = 0, x0 = 0, x1 = 0, left = 0, bx = 0, by = 0, br = 0;
    Row rows[2];
    bool still = false;
    std::vector<unsigned char> mask;

    int pitch = 0, stroke = 0, start = 0, count = 0;
    std::vector<float> passed;      // when the line gets to a stroke
    float done = 0, lands = 0;      // all of it is written, the button is there
};
static Words s_words;

// nothing kept yet, so it is set here like the page would, see .say in style.css. from the second start on it's the page's own
static void guessWords()
{
    using Microsoft::WRL::ComPtr;
    const std::wstring settings = variable(L"APPDATA") + L"\\Minaudacity\\" APP L".ini";
    wchar_t simple[8] {}, font[LF_FACESIZE] {};
    GetPrivateProfileStringW(L"application", L"simpleMode", L"true", simple, 8, settings.c_str());
    if (_wcsicmp(simple, L"false") == 0) {
        return;
    }
    NONCLIENTMETRICSW metrics { sizeof(NONCLIENTMETRICSW) };
    SystemParametersInfoW(SPI_GETNONCLIENTMETRICS, sizeof(metrics), &metrics, 0);
    GetPrivateProfileStringW(L"ui", L"application\\fontFamily", metrics.lfMessageFont.lfFaceName, font, LF_FACESIZE, settings.c_str());
    const bool usual = wcsncmp(font, L"Segoe UI", 8) == 0;

    ComPtr<ID2D1Factory> factory;
    ComPtr<IDWriteFactory> write;
    ComPtr<IDWriteTextFormat> format;
    ComPtr<ID2D1DCRenderTarget> target;
    ComPtr<IDWriteRenderingParams> plain;
    ComPtr<ID2D1SolidColorBrush> white;
    const auto look = D2D1::RenderTargetProperties(D2D1_RENDER_TARGET_TYPE_SOFTWARE, D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_IGNORE));

    const float width = s_size.cx / s_scale, height = s_size.cy / s_scale, size = std::clamp(0.116f * width, 58.0f, 290.0f);
    const float gap = std::round(10 * s_scale) / s_scale, tall = height - gap - 128, goal = std::round(std::clamp(tall - 44, 104.0f, 270.0f));
    Words w;
    w.scale = s_scale;
    w.size = size * s_scale;
    w.left = (std::clamp(0.064f * width, 28.0f, 170.0f) - 0.06f * size) * s_scale;
    if (FAILED(D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, factory.GetAddressOf()))
        || FAILED(DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED, __uuidof(IDWriteFactory), &write))
        || FAILED(write->CreateTextFormat(usual ? L"Segoe UI Variable Display" : font, nullptr, DWRITE_FONT_WEIGHT_LIGHT, DWRITE_FONT_STYLE_NORMAL,
                                          DWRITE_FONT_STRETCH_NORMAL, w.size, L"", &format))
        || FAILED(factory->CreateDCRenderTarget(&look, &target))) {
        return;
    }

    ComPtr<IDWriteTextLayout> rows[2];
    float down = 0;
    for (int i = 0; i < 2; ++i) {
        const std::wstring text = i ? L"or press" : L"Drop audio in,";
        ComPtr<IDWriteTextLayout1> spaced;
        DWRITE_LINE_METRICS line {};
        DWRITE_TEXT_METRICS all {};
        UINT32 lines = 0;
        if (FAILED(write->CreateTextLayout(text.c_str(), UINT32(text.size()), format.Get(), 100000, 100000, &rows[i])) || FAILED(rows[i].As(&spaced))) {
            return;
        }
        spaced->SetCharacterSpacing(0, -0.055f * (usual ? 1 : 0.6f) * w.size, 0, { 0, UINT32(text.size()) });
        rows[i]->GetLineMetrics(&line, 1, &lines);
        rows[i]->GetMetrics(&all);
        down = line.baseline;
        w.rows[i].base = 0.47f * s_size.cy + (i - 1) * 1.04f * w.size + (1.04f * w.size - line.height) / 2 + line.baseline;
        w.rows[i].end = w.left + all.widthIncludingTrailingWhitespace;
    }
    w.y = (gap + goal / 2 - (goal < tall ? std::round((goal - tall) / 2) : 0) - 2) * s_scale;
    w.x0 = std::round((gap + 74 + 14) * s_scale);
    w.x1 = std::round((width - gap) * s_scale);
    w.br = 0.35f * w.size;
    w.bx = w.rows[1].end + 0.2f * w.size + w.br;
    w.by = w.rows[1].base - 0.26f * w.size;

    w.width = s_size.cx;
    w.top = int(std::floor(std::min(w.rows[0].base - w.size, w.y - w.size * 0.8f)));
    w.height = int(std::ceil(std::max(w.rows[1].base + w.size * 0.4f, w.y + w.size * 0.8f))) - w.top;
    if (w.top < 0 || w.top + w.height > s_size.cy) {
        return;
    }
    for (float* at : { &w.y, &w.by, &w.rows[0].base, &w.rows[1].base }) {
        *at -= w.top;
    }

    BITMAPINFO info { { sizeof(BITMAPINFOHEADER), w.width, -w.height, 1, 32, BI_RGB } };
    void* bits = nullptr;
    const HDC dc = CreateCompatibleDC(nullptr);
    const HBITMAP bitmap = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &bits, nullptr, 0);
    const HGDIOBJ old = SelectObject(dc, bitmap);
    const RECT all { 0, 0, w.width, w.height };
    if (bits && SUCCEEDED(target->BindDC(dc, &all))) {
        target->SetDpi(96, 96);
        target->BeginDraw();
        target->Clear(D2D1::ColorF(0));
        target->SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE);
        if (SUCCEEDED(write->CreateCustomRenderingParams(1, 0, 0, DWRITE_PIXEL_GEOMETRY_FLAT, DWRITE_RENDERING_MODE_DEFAULT, &plain))) {
            target->SetTextRenderingParams(plain.Get());
        }
        target->CreateSolidColorBrush(D2D1::ColorF(0xFFFFFF), &white);
        for (int i = 0; i < 2; ++i) {
            target->DrawTextLayout({ w.left, w.rows[i].base - down }, rows[i].Get(), white.Get());
        }
        if (SUCCEEDED(target->EndDraw())) {
            GdiFlush();
            w.mask.resize(size_t(w.width) * w.height);
            for (size_t i = 0; i < w.mask.size(); ++i) {
                w.mask[i] = static_cast<unsigned char>(static_cast<UINT32*>(bits)[i] >> 8 & 255);
            }
        }
    }
    SelectObject(dc, old);
    DeleteObject(bitmap);
    DeleteDC(dc);
    if (!w.mask.empty()) {
        s_words = std::move(w);
    }
}

// the colours and the words, the app leaves them here for the next time
static void readFirst()
{
    const std::wstring path = variable(L"LOCALAPPDATA") + L"\\Minaudacity\\" APP L"\\" WIDE(START_FILE);
    const HANDLE file = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING, FILE_FLAG_SEQUENTIAL_SCAN, nullptr);
    if (file == INVALID_HANDLE_VALUE) {
        // nothing kept yet at the first start after an update, dark or light is in the settings too
        wchar_t theme[32] {};
        const std::wstring settings = variable(L"APPDATA") + L"\\Minaudacity\\" APP L".ini";
        GetPrivateProfileStringW(L"ui", L"application\\currentThemeCode", L"", theme, 32, settings.c_str());
        if (wcsstr(theme, L"dark") || wcsstr(theme, L"black")) {
            s_ground = { 18, 18, 17 };
            s_ink = { 244, 243, 240 };
        }
        guessWords();
        return;
    }
    std::string all(GetFileSize(file, nullptr), 0);
    DWORD size = 0;
    ReadFile(file, all.data(), DWORD(all.size()), &size, nullptr);
    CloseHandle(file);
    if (size != all.size() || size < 23) { // not whole
        return;
    }
    int i = 0;
    for (Color* color : { &s_ground, &s_ink, &s_picked }) {
        const unsigned long c = strtoul(all.c_str() + i * 8 + 1, nullptr, 16);
        *color = { float(c >> 16 & 255), float(c >> 8 & 255), float(c & 255) };
        ++i;
    }

    const size_t end = all.find('\n');
    if (end == std::string::npos) {
        return;
    }
    Words& w = s_words;
    std::istringstream numbers(all.substr(23, end - 23));
    numbers >> w.width >> w.height >> w.top >> w.scale >> w.size >> w.y >> w.x0 >> w.x1 >> w.left >> w.bx >> w.by >> w.br
    >> w.rows[0].base >> w.rows[0].end >> w.rows[1].base >> w.rows[1].end >> w.still;
    // another screen or another size of it, then it stands somewhere else
    if (!numbers || all.size() != end + 1 + size_t(w.width) * w.height || std::abs(w.width - s_size.cx) > 4 || std::abs(w.scale - s_scale) > 0.001f
        || w.top < 0 || w.top + w.height > s_size.cy || w.size < 20) {
        w = {};
        guessWords();
        return;
    }
    w.mask.assign(all.begin() + end + 1, all.end());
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

// ---- the first look, the same as write() and enter() in hush.js. the button runs in along a line, the line swells into the letters

static float calms(float t, float time)
{
    if (t <= 0) {
        return 0;
    }
    if (t >= time) {
        return 1;
    }
    const float s = 8.4f * t / time;
    return (1 - std::exp(-s) * (1 + s + s * s / 2)) * 1.01016f;
}

static float soft(float v)
{
    v = std::clamp(v, 0.0f, 1.0f);
    return v * v * (3 - 2 * v);
}

static float between(float a, float b, float part)
{
    return a + (b - a) * part;
}

static constexpr float SLIT = 80, FORM = 210, MOVE_AT = 40, MOVE = 270, CALM_AT = 50, CALM = 260, WHOLE = SLIT + CALM_AT + CALM, WRITE = 0.86f;
static constexpr float LINE = 0.8f, TIP = 7, OUTSIDE = -24;

// how far the button is, 0 to 1
static float runs(float time)
{
    const float w = 7.2f * time;
    return 1 - (1 + w + w * w / 2) * std::exp(-w);
}

static void cutWords()
{
    Words& w = s_words;
    w.pitch = std::max(4, int(std::lround(w.size / 37)));
    w.stroke = w.pitch - 2 * std::max(1, int(std::lround(w.pitch * 0.17f)));
    const int before = std::max(0, int(std::ceil((w.x0 - w.left) / w.pitch)));
    w.start = int(w.x0) - before * w.pitch;
    w.count = int(std::ceil((w.x1 - w.start) / w.pitch));

    w.rows[0].top = 0;
    w.rows[0].low = w.rows[1].top = int(std::lround(w.rows[1].base - w.size * 0.8f));
    w.rows[1].low = w.height;
    const int side = (w.pitch - w.stroke) / 2;
    for (int r = 0; r < 2; ++r) {
        Row& row = w.rows[r];
        row.mid = row.base - w.size * 0.3f;
        row.runs.resize(w.count);
        row.ink.assign(w.count, 0);
        for (int i = 0; i < w.count; ++i) {
            const int x = w.start + i * w.pitch;
            if (x < 0 || x + w.pitch > w.width) {
                continue;
            }
            bool on = false;
            float a = 0, was = 0;
            for (int y = row.top; y <= row.low; ++y) {
                float v = 0;
                if (y < row.low) {
                    for (int j = side; j < w.pitch - side; ++j) {
                        v += w.mask[size_t(y) * w.width + x + j];
                    }
                }
                v /= 255.0f * w.stroke;
                // the soft pixels tell where between two of them the edge really is
                if (!on && v >= 0.5f) {
                    on = true;
                    a = y + 1 - v - was;
                } else if (on && v < 0.5f) {
                    on = false;
                    const float b = y - 1 + was + v;
                    row.runs[i].push_back({ a, b, row.ink[i] });
                    row.ink[i] += b - a;
                }
                was = v;
            }
        }
        const auto blur = [&](float reach, float strength) {
            std::vector<float> out(w.count);
            const int far_ = int(std::ceil(reach * 2.4f));
            for (int i = 0; i < w.count; ++i) {
                float sum = 0, all = 0;
                for (int j = -far_; j <= reach * 2.4f; ++j) {
                    const float share = std::exp(-(j / reach) * (j / reach));
                    all += share;
                    sum += i + j >= 0 && i + j < w.count ? share * row.ink[i + j] : 0;
                }
                out[i] = sum / all * strength;
            }
            return out;
        };
        row.near_ = blur(1.5f, 1.2f);
        row.wide = blur(6, 1);
        row.line.resize(w.count);
        row.down.resize(w.count);
        for (int i = 0; i < w.count; ++i) {
            const float past = w.start + i * w.pitch - row.end;
            row.down[i] = r ? 0 : soft(past / (w.size * 1.6f));
            row.line[i] = i < before ? 0 : LINE * w.scale * (r ? std::clamp(1 - past / (w.pitch * 7), 0.0f, 1.0f) : 1);
        }
    }

    // when it gets to which stroke
    w.passed.assign(w.count, 0);
    float edge = OUTSIDE, x = OUTSIDE, quick = 0;
    int next = 0;
    for (float t = 0; next < w.count || !w.lands; t += 0.001f) {
        const float k = runs(t + 0.001f), was = x, before_ = edge;
        x = between(OUTSIDE, w.bx / w.scale, k);
        quick = std::max(quick, x - was);
        edge = std::max(x, k > 0.4f ? edge + quick * 0.92f : OUTSIDE);
        for (; next < w.count && w.start + next * w.pitch <= edge * w.scale; ++next) {
            const float at = (w.start + next * w.pitch) / w.scale;
            w.passed[next] = t + 0.001f * std::clamp((at - before_) / std::max(edge - before_, 1e-6f), 0.0f, 1.0f);
        }
        if (k > 0.9995f && !w.lands) {
            w.lands = t;
        }
    }
    w.done = std::max(w.passed.back() + WHOLE / WRITE / 1000, w.lands);
}

struct Part {
    int left, top, right, low;
};

static void paint(int x, int y, const Color& color, float seen, const Part& part)
{
    if (seen > 0 && x >= part.left && x < part.right && y >= part.top && y < part.low) {
        UINT32& at = s_pixels[y * s_size.cx + x];
        at = pixel(mix({ float(at >> 16 & 255), float(at >> 8 & 255), float(at & 255) }, color, std::min(seen, 1.0f)));
    }
}

static void bar(float x, float a, float b, float wide, const Part& part)
{
    const float half = wide / 2, reach = std::max((b - a) / 2 - half, 0.0f), middle = (a + b) / 2;
    if (b - a <= wide) {
        // a flat one has no round ends
        for (int py = int(std::floor(a)); py < b; ++py) {
            const float down = std::min(b, py + 1.0f) - std::max(a, float(py));
            for (int px = int(std::floor(x - half)); px < x + half; ++px) {
                paint(px, py + s_words.top, s_ink, down * (std::min(x + half, px + 1.0f) - std::max(x - half, float(px))), part);
            }
        }
        return;
    }
    for (int py = int(std::floor(a)); py < b; ++py) {
        const float dy = std::max(std::abs(py + 0.5f - middle) - reach, 0.0f);
        for (int px = int(std::floor(x - half)); px < x + half; ++px) {
            const float side = std::min(x + half, px + 1.0f) - std::max(x - half, float(px)), dx = px + 0.5f - x;
            paint(px, py + s_words.top, s_ink, dy > 0 ? inside(std::sqrt(dx * dx + dy * dy) - half) : side, part);
        }
    }
}

static void disc(float x, float y, float radius, float seen, const Part& part)
{
    for (int py = int(y - radius) - 1; py <= int(y + radius) + 1; ++py) {
        for (int px = int(x - radius) - 1; px <= int(x + radius) + 1; ++px) {
            paint(px, py, s_picked, seen * inside(std::hypot(px + 0.5f - x, py + 0.5f - y) - radius), part);
        }
    }
}

struct Button {
    float x, y, radius;
};

static Button button(float time)
{
    const Words& w = s_words;
    const float k = time >= w.lands ? 1 : runs(time);
    return { between(OUTSIDE * w.scale, w.bx, k), w.top + between(w.y, w.by, soft((k - 0.5f) / 0.5f)),
             between(TIP * w.scale, w.br, soft((k - 0.4f) / 0.6f)) };
}

// what changes from one moment to the next. a stroke that lies in its letter stays there, and painting all of them
// every time gave windows far more to do than there was to see
static Part moving(float before, float time)
{
    const Words& w = s_words;
    const int edge = int(std::floor(s_scale));
    Part part { int(s_size.cx) - edge, w.top + w.height, edge, w.top };
    const auto add = [&part](int left, int top, int right, int low) {
        part = { std::min(part.left, left), std::min(part.top, top), std::max(part.right, right), std::max(part.low, low) };
    };
    for (float t : { before, time }) {
        const Button b = button(t);
        const int reach = int(b.radius * 1.14f) + 3;
        add(int(b.x) - reach, int(b.y) - reach, int(b.x) + reach, int(b.y) + reach);
    }
    const auto from = std::upper_bound(w.passed.begin(), w.passed.end(), before - WHOLE / WRITE / 1000);
    const auto to = std::upper_bound(w.passed.begin(), w.passed.end(), time);
    if (from < to) {
        add(w.start + int(from - w.passed.begin()) * w.pitch, w.top, w.start + int(to - w.passed.begin()) * w.pitch, w.top + w.height);
    }
    const int left = std::max(part.left, edge); // the button comes from outside, never nothing at all
    return { left, std::max(part.top, w.top), std::max(std::min(part.right, int(s_size.cx) - edge), left + 1), std::min(part.low, w.top + w.height) };
}

// all of it at one moment, full is how much of the button is pink
static void drawWords(float time, float full, const Part& part)
{
    const Words& w = s_words;
    const UINT32 ground = pixel(s_ground);
    for (int y = part.top; y < part.low; ++y) {
        std::fill(s_pixels + y * s_size.cx + part.left, s_pixels + y * s_size.cx + part.right, ground);
    }

    const float beat = time * 1000 / 2;
    for (int r = 0; r < 2; ++r) {
        const Row& row = w.rows[r];
        for (int i = 0; i < w.count; ++i) {
            const int x = w.start + i * w.pitch;
            if (x + w.pitch <= part.left || x >= part.right || time < w.passed[i]) {
                continue;
            }
            // 0 in its letter and WHOLE in the line
            const float u = std::max(WHOLE - (time - w.passed[i]) * 1000 * WRITE, 0.0f);
            if (u < SLIT) {
                const float gap = (w.pitch - w.stroke) / 2.0f * soft(u / SLIT);
                for (int px = std::max(x, 0); px < std::min(x + w.pitch, w.width); ++px) {
                    const float share = std::clamp(px + 1 - x - gap, 0.0f, 1.0f) * std::clamp(x + w.pitch - gap - px, 0.0f, 1.0f);
                    for (int y = row.top; y < row.low; ++y) {
                        if (const int m = w.mask[size_t(y) * w.width + px]) {
                            paint(px, y + w.top, s_ink, m / 255.0f * share, part);
                        }
                    }
                }
            }
            const float v = u - SLIT;
            if (v <= 0) {
                continue;
            }
            const float ink = row.ink[i], fast = calms(v, FORM * 0.62f), c = calms(v - CALM_AT, CALM), e = calms(v, FORM), middle = x + w.pitch / 2.0f;
            const float way = std::abs(middle - w.bx) / w.pitch;
            const float h = between(between(row.near_[i], row.wide[i], c) * (1 - e * 0.55f * (0.5f - 0.5f * std::cos(way / 1.3f + beat / 26))), row.line[i], c);
            const float mid = between(row.mid, w.y, between(calms(v - MOVE_AT, MOVE), 1, row.down[i]));
            const float line = LINE * w.scale, stroke = float(w.stroke);
            const float thin = r ? std::max(std::clamp(std::abs(mid - w.y) / (line * 3), 0.0f, 1.0f), std::clamp((h - line) / stroke, 0.0f, 1.0f)) : 1;
            if (thin < 0.03f) {
                continue;
            }
            if (ink > 0 && e < 0.985f) {
                const float by = mid - row.mid;
                for (size_t j = 0; j < row.runs[i].size(); ++j) {
                    // the pieces of a letter reach into each other, so they close up before they are there
                    const Row::Run& run = row.runs[i][j];
                    const float top = mid - h / 2 + h * run.off / ink, low = top + h * (run.b - run.a) / ink;
                    bar(middle, j ? between(run.a + by, top - h * 0.3f, fast) : between(run.a + by, top, e),
                        j + 1 < row.runs[i].size() ? between(run.b + by, low + h * 0.3f, fast) : between(run.b + by, low, e), stroke, part);
                }
            } else {
                const float tall = (ink > 0 ? h : h * e) * thin;
                bar(middle, mid - tall / 2, mid + tall / 2,
                    between(ink > 0 ? stroke : stroke * e, float(w.pitch), std::clamp((stroke - h) / (stroke - line), 0.0f, 1.0f) * e), part);
            }
        }
    }

    // the button, pale till the app is there and pink from the middle on as far as it is
    const auto [x, y, radius] = button(time);
    const float turn = w.still || time < w.lands ? 0 : std::fmod(time - w.lands, 2.6f) / 1.3f;
    disc(x, y, radius * (1 + 0.13f * soft(turn < 1 ? turn : 2 - turn)), 0.34f, part);
    disc(x, y, std::max(radius * full, std::min(radius, TIP * w.scale)), 1, part);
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
        readFirst();
        // it opens w/ that file, so the page has no words there
        if (__argc > 1) {
            s_words = {};
        }
        drawWindow();
        if (!s_words.mask.empty()) {
            cutWords();
        }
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

// goes on in whole pictures of the screen, so every step is as wide as the one before even when it woke up a bit late
static float nextStep(float before)
{
    static float length = 0, last = 0;
    const float time = now();
    if (!length) {
        DWM_TIMING_INFO info { sizeof(DWM_TIMING_INFO) };
        LARGE_INTEGER second;
        QueryPerformanceFrequency(&second);
        length = SUCCEEDED(DwmGetCompositionTimingInfo(nullptr, &info)) ? float(double(info.qpcRefreshPeriod) / double(second.QuadPart)) : -1;
        length = length > 0.001f && length < 0.05f ? length : -1;
    }
    const float went = time - last;
    last = time;
    if (length < 0 || went > 0.1f) {
        return std::max(time, before);
    }
    const float step = before + std::max(std::round(went / length), 1.0f) * length;
    return std::max(step + (time - step) * 0.05f, before);
}

static DWORD WINAPI run(void*)
{
    SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL); // it does little, but stays smooth when all else is busy
    if (!show()) {
        SetEvent(s_up);
        return 0;
    }

    // the page counts from the same moment
    now();
    if (!s_words.mask.empty()) {
        FILETIME file;
        GetSystemTimePreciseAsFileTime(&file);
        s_started = double((ULONGLONG(file.dwHighDateTime) << 32 | file.dwLowDateTime) - 116444736000000000ULL) / 10000;
    }
    SetEvent(s_up);

    float seen = 0.4f, before = 0, full = 0, reached = 0, since = 0;
    while (!s_closes) {
        MSG message;
        while (PeekMessageW(&message, nullptr, 0, 0, PM_REMOVE)) {
            DispatchMessageW(&message);
        }

        const float time = s_started ? nextStep(before) : now();
        if (s_started) {
            const Words& w = s_words;
            // full when the page takes over, that's when it can be pressed
            const float loaded = w.still || time > w.done - 0.08f ? float(s_loaded) : std::min(float(s_loaded), 0.97f), dt = time - before;
            if (loaded != reached) {
                reached = loaded;
                since = time;
            }
            // goes on a bit by itself between two steps, so it never stands still
            const float goal = loaded >= 1 ? 1 : std::min(loaded + 0.2f * (1 - std::exp((since - time) / 0.5f)), 0.97f);
            full = goal - (goal - full) * std::exp(-dt / (loaded >= 1 ? 0.018f : 0.1f));
            full = loaded >= 1 && full > 0.995f ? 1 : full;

            const Part part = w.still ? moving(before ? 100.0f : 0.0f, 100) : moving(before, time);
            before = time;
            const float come = std::min(time / COMES_FOR, 1.0f);
            seen = 0.4f + 0.6f * come * (2 - come);
            drawWords(w.still ? 100 : time, full, part);
            const RECT changed { part.left, part.top, part.right, part.low };
            present(seen, &changed);
        } else if (seen < 1) {
            const float part = std::min(time / COMES_FOR, 1.0f);
            seen = 0.4f + 0.6f * part * (2 - part);
            present(seen, nullptr);
        } else {
            // nothing moves, so it sleeps
            WaitMessage();
            continue;
        }
        if (FAILED(DwmFlush())) {
            Sleep(8);
        }
    }
    DestroyWindow(s_window);
    return 0;
}

static void loaded(float part)
{
    s_loaded = part;
}

static int leave()
{
    return s_started ? std::max(80, s_words.still ? 0 : int((s_words.done - now()) * 1000) + 20) : 0; // the button needs a moment to get full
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
    const au::appshell::StartWindow window { s_window, s_started, loaded, leave, close };
    return start(s_window ? &window : nullptr);
}
