/*
 * Audacity: A Digital Audio Editor
 */
#include "winwindowshadow.h"

#include <algorithm>
#include <cmath>
#include <vector>

#include "log.h"

using namespace au::appshell;

namespace {
constexpr double MARGIN = 64.0;      // how far it reaches, in pixels at 100 %
constexpr int COMES_AFTER = 210;     // windows moves the window to its place first
constexpr double RESTS = 0.6;        // another app is in front

struct Layer {
    double blur, down, strength;
};
// one far and wide, one close to the edge
constexpr Layer LAYERS[] = { { 19.0, 11.0, 0.30 }, { 4.0, 2.0, 0.14 } };

// how far a point is from the edge of a round box, less than zero is inside
double distance(double x, double y, double width, double height, double radius)
{
    const double dx = std::abs(x - width / 2) - width / 2 + radius, dy = std::abs(y - height / 2) - height / 2 + radius;
    return std::hypot(std::max(dx, 0.0), std::max(dy, 0.0)) + std::min(std::max(dx, dy), 0.0) - radius;
}
}

WinWindowShadow::WinWindowShadow()
{
    m_comes.setSingleShot(true);
    QObject::connect(&m_comes, &QTimer::timeout, &m_comes, [this]() {
        if (!isNeeded()) {
            return;
        }
        if (m_of->opacity() < 1.0) {
            m_comes.start(COMES_AFTER); // the app isn't there yet, it starts see-through
            return;
        }
        m_shown = true;
        follow();
        ShowWindow(m_hwnd, SW_SHOWNOACTIVATE);
        fadeTo(m_active ? 1.0 : RESTS, 180);
    });
    QObject::connect(&m_fade, &QVariantAnimation::valueChanged, &m_fade, [this](const QVariant& value) {
        setStrength(value.toDouble());
    });
}

WinWindowShadow::~WinWindowShadow()
{
    if (m_hwnd && IsWindow(m_hwnd)) {
        DestroyWindow(m_hwnd);
    }
}

void WinWindowShadow::init(QWindow* of)
{
    static const wchar_t* NAME = L"MinaudacityShadow";

    WNDCLASSEXW look = { sizeof(WNDCLASSEXW) };
    look.lpfnWndProc = DefWindowProcW;
    look.hInstance = GetModuleHandleW(nullptr);
    look.lpszClassName = NAME;
    RegisterClassExW(&look); // the second time it's there already

    m_of = of;
    m_window = (HWND)of->winId();
    m_hwnd = CreateWindowExW(WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW, NAME, L"", WS_POPUP,
                             0, 0, 0, 0, m_window, nullptr, look.hInstance, nullptr);
    if (!m_hwnd) {
        LOGE() << "no shadow, error " << GetLastError();
    }
}

void WinWindowShadow::setRadius(double radius)
{
    if (m_radius != radius) {
        m_radius = radius;
        follow();
    }
}

void WinWindowShadow::setActive(bool active)
{
    if (m_active != active) {
        m_active = active;
        if (m_shown && !m_leaving) {
            fadeTo(active ? 1.0 : RESTS, 160);
        }
    }
}

void WinWindowShadow::setLeaving(bool leaving)
{
    if (m_leaving == leaving) {
        return;
    }
    m_leaving = leaving;
    if (leaving) {
        m_comes.stop();
    }
    if (m_shown) {
        fadeTo(leaving ? 0.0 : m_active ? 1.0 : RESTS, 140);
    } else {
        follow();
    }
}

// filling the screen there is no room for one
bool WinWindowShadow::isNeeded() const
{
    if (!m_hwnd || !IsWindowVisible(m_window) || IsIconic(m_window) || IsZoomed(m_window)) {
        return false;
    }
    RECT window;
    MONITORINFO monitor = { sizeof(MONITORINFO) };
    return GetWindowRect(m_window, &window) && GetMonitorInfoW(MonitorFromWindow(m_window, MONITOR_DEFAULTTONEAREST), &monitor)
           && !EqualRect(&window, &monitor.rcMonitor);
}

void WinWindowShadow::hide()
{
    m_comes.stop();
    m_fade.stop();
    if (m_shown) {
        m_shown = false;
        ShowWindow(m_hwnd, SW_HIDE);
    }
    m_strength = 0.0;
}

void WinWindowShadow::follow()
{
    if (!m_hwnd) {
        return;
    }
    if (!isNeeded()) {
        hide();
        return;
    }
    if (!m_shown) {
        if (!m_comes.isActive() && !m_leaving) {
            m_comes.start(COMES_AFTER);
        }
        return;
    }

    RECT window;
    GetWindowRect(m_window, &window);
    const double scale = m_of->devicePixelRatio();
    const SIZE size { window.right - window.left, window.bottom - window.top };
    if (size.cx != m_size.cx || size.cy != m_size.cy || m_drawnRadius != m_radius || m_drawnScale != scale) {
        draw(window, scale);
        return;
    }
    const int margin = int(std::ceil(MARGIN * scale));
    SetWindowPos(m_hwnd, nullptr, window.left - margin, window.top - margin, 0, 0,
                 SWP_NOSIZE | SWP_NOZORDER | SWP_NOOWNERZORDER | SWP_NOACTIVATE | SWP_NOREDRAW);
}

void WinWindowShadow::draw(const RECT& window, double scale)
{
    const int width = window.right - window.left, height = window.bottom - window.top, margin = int(std::ceil(MARGIN * scale));
    const int wide = width + margin * 2, high = height + margin * 2;
    if (width <= 0 || height <= 0) {
        return;
    }

    BITMAPINFO info = {};
    info.bmiHeader = { sizeof(BITMAPINFOHEADER), wide, -high, 1, 32, BI_RGB, 0, 0, 0, 0, 0 };
    void* bits = nullptr;
    HDC screen = GetDC(nullptr);
    HDC dc = CreateCompatibleDC(screen);
    HBITMAP bitmap = CreateDIBSection(screen, &info, DIB_RGB_COLORS, &bits, nullptr, 0);
    if (bitmap && bits) {
        const HGDIOBJ old = SelectObject(dc, bitmap);
        DWORD* pixels = static_cast<DWORD*>(bits);

        const double radius = std::min(m_radius * scale, std::min(width, height) / 2.0);
        auto alpha = [&](int px, int py) {
            const double x = px + 0.5 - margin, y = py + 0.5 - margin;
            const double open = std::clamp(distance(x, y, width, height, radius) + 0.5, 0.0, 1.0);
            if (open <= 0.0) {
                return DWORD(0);
            }
            double light = 1.0;
            for (const Layer& layer : LAYERS) {
                const double blur = layer.blur * scale, round = std::min(radius + blur * 0.6, std::min(width, height) / 2.0);
                light *= 1.0 - layer.strength * 0.5
                         * std::erfc(distance(x, y - layer.down * scale, width, height, round) / (blur * 1.41421356));
            }
            // nothing of it is left where it ends
            const double edge = std::min({ px + 0.5, py + 0.5, wide - px - 0.5, high - py - 0.5 }) / (margin * 0.5);
            return DWORD(std::lround(255.0 * open * (1.0 - light) * std::clamp(edge, 0.0, 1.0))) << 24;
        };

        // only the corners are worked out pixel by pixel, between them one row or column is like the other
        const int corner = margin + int(std::ceil(radius + (LAYERS[0].blur * 0.6 + LAYERS[0].down) * scale)) + 2;
        const int across = std::min(corner, (wide + 1) / 2), down = std::min(corner, (high + 1) / 2);
        auto row = [&](int y) {
            DWORD* line = pixels + size_t(y) * wide;
            for (int x = 0; x < across; ++x) {
                line[x] = line[wide - 1 - x] = alpha(x, y);
            }
            std::fill(line + across, line + std::max(across, wide - across), line[across - 1]);
        };
        for (int y = 0; y < down; ++y) {
            row(y);
            row(high - 1 - y);
        }
        if (high > down * 2) {
            row(down);
            const DWORD* same = pixels + size_t(down) * wide;
            for (int y = down + 1; y < high - down; ++y) {
                std::copy(same, same + wide, pixels + size_t(y) * wide);
            }
        }

        POINT at { window.left - margin, window.top - margin }, from { 0, 0 };
        SIZE size { wide, high };
        BLENDFUNCTION blend { AC_SRC_OVER, 0, BYTE(std::lround(m_strength * 255.0)), AC_SRC_ALPHA };
        if (UpdateLayeredWindow(m_hwnd, screen, &at, &size, dc, &from, 0, &blend, ULW_ALPHA)) {
            m_size = { width, height };
            m_drawnRadius = m_radius;
            m_drawnScale = scale;
        }
        SelectObject(dc, old);
    }
    if (bitmap) {
        DeleteObject(bitmap);
    }
    DeleteDC(dc);
    ReleaseDC(nullptr, screen);
}

void WinWindowShadow::fadeTo(double strength, int time)
{
    m_fade.stop();
    if (uiConfiguration()->isReducedMotion()) {
        setStrength(strength);
        return;
    }
    m_fade.setStartValue(m_strength);
    m_fade.setEndValue(strength);
    m_fade.setDuration(time);
    m_fade.start();
}

void WinWindowShadow::setStrength(double strength)
{
    m_strength = strength;
    BLENDFUNCTION blend { AC_SRC_OVER, 0, BYTE(std::lround(strength * 255.0)), AC_SRC_ALPHA };
    UpdateLayeredWindow(m_hwnd, nullptr, nullptr, nullptr, nullptr, nullptr, 0, &blend, ULW_ALPHA);
}
