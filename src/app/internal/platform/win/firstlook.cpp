/*
 * Audacity: A Digital Audio Editor
 */
#include "firstlook.h"

#include <d2d1.h>
#include <dwrite_1.h>
#include <wrl.h>

#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <sstream>
#include <string>

#include "appshell/startwindow.h"
#include "place.h"

static constexpr int ROUND = 36;    // same as in AppWindow.qml

using Color = FirstLook::Color;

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

static constexpr float SLIT = 80, FORM = 210, MOVE_AT = 40, MOVE = 270, CALM_AT = 50, CALM = 260, WHOLE = SLIT + CALM_AT + CALM,
                       WRITE = 0.86f;
static constexpr float LINE = 0.8f, TIP = 7, OUTSIDE = -24, SPREAD = 1100; // the last one in dip a second, when the words come out of the button

// how far the button is, 0 to 1
static float runs(float time)
{
    const float w = 7.2f * time;
    return 1 - (1 + w + w * w / 2) * std::exp(-w);
}

FirstLook::FirstLook(UINT32* pixels, SIZE size, float scale, bool plain)
    : m_pixels(pixels), m_size(size), m_scale(scale)
{
    // the advanced mode has no words
    read(!plain && setting(L"application", L"simpleMode", L"true") != L"false");
    window();
    if (plays()) {
        cut();
    }
}

// ---- what it needs, the app leaves the colours, the places and the letters as they stand on its page

void FirstLook::read(bool words)
{
    const HANDLE file = CreateFileW((dataFolder() + WIDE(START_FILE)).c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr,
                                    OPEN_EXISTING, FILE_FLAG_SEQUENTIAL_SCAN, nullptr);
    if (file == INVALID_HANDLE_VALUE) {
        // the very first start
        followTheme();
        if (words) {
            guess();
        }
        return;
    }
    std::string all(GetFileSize(file, nullptr), 0);
    DWORD size = 0;
    ReadFile(file, all.data(), DWORD(all.size()), &size, nullptr);
    CloseHandle(file);
    const size_t end = all.find('\n');
    if (size != all.size() || size < 23 || end == std::string::npos) { // not whole
        return;
    }

    const char* code = all.c_str();
    for (Color* color : { &m_ground, &m_ink, &m_picked }) {
        const unsigned long c = strtoul(code + 1, nullptr, 16);
        *color = { float(c >> 16 & 255), float(c >> 8 & 255), float(c & 255) };
        code += 8;
    }
    // versions up to 1.0.13 kept a yellowish white here, it would flash once after an update
    if (int(m_ground.r) == 238 && int(m_ground.g) == 236 && int(m_ground.b) == 231) {
        m_ground = { 252, 252, 252 };
    }
    followTheme();
    if (!words) {
        return;
    }
    if (end < 25) { // only the colours so far
        guess();
        return;
    }

    Words w;
    std::istringstream numbers(all.substr(23, end - 23));
    numbers >> w.width >> w.height >> w.top >> w.scale >> w.size >> w.y >> w.x0 >> w.x1 >> w.left >> w.bx >> w.by >> w.br
    >> w.rows[0].base >> w.rows[0].end >> w.rows[1].base >> w.rows[1].end;
    // another screen or another size of it, then it stands somewhere else
    if (!numbers || all.size() != end + 1 + size_t(w.width) * w.height || std::abs(w.width - m_size.cx) > 4
        || std::abs(w.scale - m_scale) > 0.001f
        || w.top < 0 || w.top + w.height > m_size.cy || w.size < 20) {
        guess();
        return;
    }
    w.mask.assign(all.begin() + end + 1, all.end());
    m_words = std::move(w);
}

// dark or light is what the settings say, like for the page, so it never comes up in one and flips to the other
void FirstLook::followTheme()
{
    const std::wstring theme = setting(L"ui", L"application\\currentThemeCode", L"light");
    const bool dark = theme.find(L"dark") != std::wstring::npos || theme.find(L"black") != std::wstring::npos;
    if (dark == (m_ground.g < 128)) {
        return;
    }
    m_ground = dark ? Color { 18, 18, 17 } : Color { 252, 252, 252 };
    m_ink = dark ? Color { 244, 244, 244 } : Color { 22, 22, 22 };
}

// nothing kept yet, so it is set here like the page would, see .say in style.css
void FirstLook::guess()
{
    using Microsoft::WRL::ComPtr;
    NONCLIENTMETRICSW metrics { sizeof(NONCLIENTMETRICSW) };
    SystemParametersInfoW(SPI_GETNONCLIENTMETRICS, sizeof(metrics), &metrics, 0);
    const std::wstring font = setting(L"ui", L"application\\fontFamily", metrics.lfMessageFont.lfFaceName);
    const bool usual = font.rfind(L"Segoe UI", 0) == 0;

    ComPtr<ID2D1Factory> factory;
    ComPtr<IDWriteFactory> write;
    ComPtr<IDWriteTextFormat> format;
    ComPtr<ID2D1DCRenderTarget> target;
    ComPtr<IDWriteRenderingParams> plain;
    ComPtr<ID2D1SolidColorBrush> white;
    const auto look
        = D2D1::RenderTargetProperties(D2D1_RENDER_TARGET_TYPE_SOFTWARE,
                                       D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_IGNORE));

    const float width = m_size.cx / m_scale, height = m_size.cy / m_scale, size = std::clamp(0.116f * width, 58.0f, 290.0f);
    const float gap = std::round(10 * m_scale) / m_scale, tall = height - gap - 128,
                goal = std::round(std::clamp(tall - 44, 104.0f, 270.0f));
    Words w;
    w.scale = m_scale;
    w.size = size * m_scale;
    w.left = (std::clamp(0.064f * width, 28.0f, 170.0f) - 0.06f * size) * m_scale;
    if (FAILED(D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, factory.GetAddressOf()))
        || FAILED(DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED, __uuidof(IDWriteFactory), &write))) {
        return;
    }
    // windows 10 only has the plain one, the page takes that too then
    const wchar_t* newer = L"Segoe UI Variable Display";
    ComPtr<IDWriteFontCollection> fonts;
    UINT32 at = 0;
    BOOL there = FALSE;
    if (SUCCEEDED(write->GetSystemFontCollection(&fonts))) {
        fonts->FindFamilyName(newer, &at, &there);
    }
    if (FAILED(write->CreateTextFormat(usual ? (there ? newer : L"Segoe UI") : font.c_str(), nullptr, DWRITE_FONT_WEIGHT_LIGHT,
                                       DWRITE_FONT_STYLE_NORMAL,
                                       DWRITE_FONT_STRETCH_NORMAL, w.size, L"", & format))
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
        if (FAILED(write->CreateTextLayout(text.c_str(), UINT32(text.size()), format.Get(), 100000, 100000,
                                           &rows[i])) || FAILED(rows[i].As(&spaced))) {
            return;
        }
        spaced->SetCharacterSpacing(0, -0.055f * (usual ? 1 : 0.6f) * w.size, 0, { 0, UINT32(text.size()) });
        rows[i]->GetLineMetrics(&line, 1, &lines);
        rows[i]->GetMetrics(&all);
        down = line.baseline;
        w.rows[i].base = 0.47f * m_size.cy + (i - 1) * 1.04f * w.size + (1.04f * w.size - line.height) / 2 + line.baseline;
        w.rows[i].end = w.left + all.widthIncludingTrailingWhitespace;
    }
    w.y = (gap + goal / 2 - (goal < tall ? std::round((goal - tall) / 2) : 0) - 2) * m_scale;
    w.x0 = std::round((gap + 74 + 14) * m_scale);
    w.x1 = std::round((width - gap) * m_scale);
    w.br = 0.35f * w.size;
    w.bx = w.rows[1].end + 0.2f * w.size + w.br;
    w.by = w.rows[1].base - 0.26f * w.size;

    w.width = m_size.cx;
    w.top = int(std::floor(std::min(w.rows[0].base - w.size, w.y - w.size * 0.8f)));
    w.height = int(std::ceil(std::max(w.rows[1].base + w.size * 0.4f, w.y + w.size * 0.8f))) - w.top;
    if (w.top < 0 || w.top + w.height > m_size.cy) {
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
        m_words = std::move(w);
    }
}

void FirstLook::cut()
{
    Words& w = m_words;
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
    for (float t = 0; next < w.count || !w.landed; t += 0.001f) {
        const float k = runs(t + 0.001f), was = x, before_ = edge;
        x = between(OUTSIDE, w.bx / w.scale, k);
        quick = std::max(quick, x - was);
        edge = std::max(x, k > 0.4f ? edge + quick * 0.92f : OUTSIDE);
        for (; next < w.count && w.start + next * w.pitch <= edge * w.scale; ++next) {
            const float at = (w.start + next * w.pitch) / w.scale;
            w.passed[next] = t + 0.001f * std::clamp((at - before_) / std::max(edge - before_, 1e-6f), 0.0f, 1.0f);
        }
        if (k > 0.9995f && !w.landed) {
            w.landed = t;
        }
    }
    w.done = std::max(w.passed.back() + WHOLE / WRITE / 1000, w.landed);
    if (!animated()) {
        w.passed.assign(w.count, -WHOLE / WRITE / 1000);
        w.landed = w.done = 0;
    }
}

// the sound starts at the button and goes both ways, every stroke swells up where its letter is
void FirstLook::lands()
{
    if (!plays()) {
        return;
    }
    Words& w = m_words;
    m_lands = true;
    w.landed = w.done = 0;
    for (int i = 0; i < w.count; ++i) {
        const float away = std::abs(w.start + (i + 0.5f) * w.pitch - w.bx) - w.br;
        w.passed[i] = animated() ? std::max(away, 0.0f) / w.scale / SPREAD : -WHOLE / WRITE / 1000;
        if (w.rows[0].ink[i] > 0 || w.rows[1].ink[i] > 0) {
            w.done = std::max(w.done, w.passed[i] + WHOLE / WRITE / 1000);
        }
        w.rows[0].line[i] = w.rows[1].line[i] = 0;
    }
}

// ---- painting

// the empty window w/ its thin line, like html::before in style.css
void FirstLook::window()
{
    const float radius = ROUND * m_scale, line = std::floor(m_scale), width = float(m_size.cx), height = float(m_size.cy);
    const Color edge = mix(m_ground, m_ink, 0.09f);
    const UINT32 ground = pixel(m_ground);
    const int corner = int(std::ceil(radius)) + 1;

    for (int y = 0; y < m_size.cy; ++y) {
        UINT32* row = m_pixels + y * m_size.cx;
        const bool ends = y < corner || y >= m_size.cy - corner;
        for (int x = 0; x < m_size.cx; ++x) {
            if (x == (ends ? corner : int(line) + 1) && y > line && y < height - line - 1) {
                const int to = m_size.cx - x;
                std::fill(row + x, row + to, ground);
                x = to;
            }
            const float dx = std::abs(x + 0.5f - width / 2) - width / 2 + radius,
                        dy = std::abs(y + 0.5f - height / 2) - height / 2 + radius;
            const float out = std::hypot(std::max(dx, 0.0f), std::max(dy, 0.0f)) + std::min(std::max(dx, dy), 0.0f) - radius;
            row[x] = pixel(mix(edge, m_ground, inside(out + line)), inside(out));
        }
    }
}

void FirstLook::dot(int x, int y, const Color& color, float seen, const Area& area)
{
    if (seen > 0 && x >= area.left && x < area.right && y >= area.top && y < area.low) {
        UINT32& at = m_pixels[y * m_size.cx + x];
        at = pixel(mix({ float(at >> 16 & 255), float(at >> 8 & 255), float(at & 255) }, color, std::min(seen, 1.0f)));
    }
}

void FirstLook::bar(float x, float a, float b, float wide, const Area& area)
{
    const float half = wide / 2, reach = std::max((b - a) / 2 - half, 0.0f), middle = (a + b) / 2;
    if (b - a <= wide) {
        // a flat one has no round ends
        for (int py = int(std::floor(a)); py < b; ++py) {
            const float down = std::min(b, py + 1.0f) - std::max(a, float(py));
            for (int px = int(std::floor(x - half)); px < x + half; ++px) {
                dot(px, py + m_words.top, m_ink, down * (std::min(x + half, px + 1.0f) - std::max(x - half, float(px))), area);
            }
        }
        return;
    }
    for (int py = int(std::floor(a)); py < b; ++py) {
        const float dy = std::max(std::abs(py + 0.5f - middle) - reach, 0.0f);
        for (int px = int(std::floor(x - half)); px < x + half; ++px) {
            const float side = std::min(x + half, px + 1.0f) - std::max(x - half, float(px)), dx = px + 0.5f - x;
            dot(px, py + m_words.top, m_ink, dy > 0 ? inside(std::sqrt(dx * dx + dy * dy) - half) : side, area);
        }
    }
}

void FirstLook::disc(float x, float y, float radius, float seen, const Area& area)
{
    for (int py = int(y - radius) - 1; py <= int(y + radius) + 1; ++py) {
        for (int px = int(x - radius) - 1; px <= int(x + radius) + 1; ++px) {
            dot(px, py, m_picked, seen * inside(std::hypot(px + 0.5f - x, py + 0.5f - y) - radius), area);
        }
    }
}

FirstLook::Button FirstLook::button(float time) const
{
    const Words& w = m_words;
    const float k = time >= w.landed ? 1 : runs(time);
    return { between(OUTSIDE * w.scale, w.bx, k), w.top + between(w.y, w.by, soft((k - 0.5f) / 0.5f)),
             between(TIP * w.scale, w.br, soft((k - 0.4f) / 0.6f)) };
}

FirstLook::Area FirstLook::moving(float before, float time) const
{
    const Words& w = m_words;
    const int edge = int(std::floor(m_scale));
    Area area { int(m_size.cx) - edge, w.top + w.height, edge, w.top };
    const auto add = [&area](int left, int top, int right, int low) {
        area = { std::min(area.left, left), std::min(area.top, top), std::max(area.right, right), std::max(area.low, low) };
    };
    for (float t : { before, time }) {
        const Button b = button(t);
        const int reach = int(b.radius) + 3;
        add(int(b.x) - reach, int(b.y) - reach, int(b.x) + reach, int(b.y) + reach);
    }
    // the strokes that are on their way, one that lies in its letter stays there
    const auto moves = [&](float passed) { return passed >= before - WHOLE / WRITE / 1000 && passed <= time; };
    const auto from = std::find_if(w.passed.begin(), w.passed.end(), moves);
    const auto to = std::find_if(w.passed.rbegin(), w.passed.rend(), moves).base();
    if (from < to) {
        add(w.start + int(from - w.passed.begin()) * w.pitch, w.top, w.start + int(to - w.passed.begin()) * w.pitch, w.top + w.height);
    }
    // the button comes from outside, never nothing at all
    const int left = std::max(area.left, edge);
    return { left, std::max(area.top, w.top), std::max(std::min(area.right, int(m_size.cx) - edge), left + 1), std::min(area.low,
                                                                                                                        w.top + w.height) };
}

void FirstLook::paint(float time, float full, const Area& area)
{
    const Words& w = m_words;
    const UINT32 ground = pixel(m_ground);
    for (int y = area.top; y < area.low; ++y) {
        std::fill(m_pixels + y * m_size.cx + area.left, m_pixels + y * m_size.cx + area.right, ground);
    }

    const float beat = time * 1000 / 2;
    for (int r = 0; r < 2; ++r) {
        const Row& row = w.rows[r];
        for (int i = 0; i < w.count; ++i) {
            const int x = w.start + i * w.pitch;
            if (x + w.pitch <= area.left || x >= area.right || time < w.passed[i]) {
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
                            dot(px, y + w.top, m_ink, m / 255.0f * share, area);
                        }
                    }
                }
            }
            const float v = u - SLIT;
            if (v <= 0) {
                continue;
            }
            const float ink = row.ink[i], fast = calms(v, FORM * 0.62f), c = calms(v - CALM_AT, CALM), e = calms(v, FORM),
                        middle = x + w.pitch / 2.0f;
            const float way = std::abs(middle - w.bx) / w.pitch;
            const float h
                = between(between(row.near_[i], row.wide[i], c) * (1 - e * 0.55f * (0.5f - 0.5f * std::cos(
                                                                                        way / 1.3f + beat / 26))), row.line[i], c);
            const float mid = m_lands ? row.mid : between(row.mid, w.y, between(calms(v - MOVE_AT, MOVE), 1, row.down[i]));
            const float line = LINE * w.scale, stroke = float(w.stroke);
            const float thin = r
                               && !m_lands ? std::max(std::clamp(std::abs(mid - w.y) / (line * 3), 0.0f, 1.0f),
                                                      std::clamp((h - line) / stroke, 0.0f, 1.0f)) : 1;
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
                        j + 1 < row.runs[i].size() ? between(run.b + by, low + h * 0.3f, fast) : between(run.b + by, low, e), stroke, area);
                }
            } else {
                const float tall = (ink > 0 ? h : h * e) * thin;
                bar(middle, mid - tall / 2, mid + tall / 2,
                    between(ink > 0 ? stroke : stroke* e, float(w.pitch), std::clamp((stroke - h) / (stroke - line), 0.0f, 1.0f) * e),
                    area);
            }
        }
    }

    // the button, pale till the app is there and pink from the middle on as far as it is. its ring only breathes on the page
    const auto [x, y, radius] = button(time);
    disc(x, y, radius, 0.34f, area);
    disc(x, y, std::max(radius * full, std::min(radius, TIP * w.scale)), 1, area);
}
