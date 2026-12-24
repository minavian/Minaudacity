/*
* Audacity: A Digital Audio Editor
*/
#pragma once

#include "../igainpreview.h"

namespace au::effects {
class GainPreview : public IGainPreview
{
public:
    void begin(double from, double to, const std::vector<long long>& tracks) override
    {
        m_open = true;
        m_state = { false, 1.0, from, to, tracks };
    }

    void setGain(double gain) override
    {
        if (!m_open || (m_state.active && m_state.gain == gain)) {
            return;
        }
        m_state.active = true;
        m_state.gain = gain;
        m_changed.notify();
    }

    void end() override
    {
        m_open = false;
        if (m_state.active) {
            m_state.active = false;
            m_changed.notify();
        }
    }

    const State& state() const override { return m_state; }
    muse::async::Notification changed() const override { return m_changed; }

private:
    bool m_open = false;
    State m_state;
    muse::async::Notification m_changed;
};
}
