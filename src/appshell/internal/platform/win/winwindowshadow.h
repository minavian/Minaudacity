/*
 * Audacity: A Digital Audio Editor
 */
#pragma once

#include <QTimer>
#include <QVariantAnimation>
#include <QWindow>

#include "windows.h"

#include "framework/global/modularity/ioc.h"
#include "framework/ui/iuiconfiguration.h"

namespace au::appshell {
//! the soft shadow around the window, windows itself only has one for corners of its own size
//! it's a window of its own w/ a hole in the middle, the main one owns it, so it goes w/ it to other desktops and never lies on top of other apps
class WinWindowShadow
{
    muse::GlobalInject<muse::ui::IUiConfiguration> uiConfiguration;

public:
    WinWindowShadow();
    ~WinWindowShadow();

    void init(QWindow* window);

    // corners of the window, in pixels at 100 %
    void setRadius(double radius);
    void setActive(bool active);
    // it goes together w/ the window
    void setLeaving(bool leaving);

    // the window moved, got another size or went away
    void follow();

private:
    bool isNeeded() const;
    void hide();
    void draw(const RECT& window, double scale);
    void fadeTo(double strength, int time);
    void setStrength(double strength);

    QWindow* m_of = nullptr;
    HWND m_window = nullptr;
    HWND m_hwnd = nullptr;

    double m_radius = 0.0;
    double m_strength = 0.0;
    bool m_active = true;
    bool m_shown = false;
    bool m_leaving = false;

    // what is drawn right now
    SIZE m_size {};
    double m_drawnRadius = -1.0;
    double m_drawnScale = 0.0;

    QTimer m_comes;
    QVariantAnimation m_fade;
};
}
