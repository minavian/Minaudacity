/*
* Audacity: A Digital Audio Editor
*/
#pragma once

#include <vector>

#include "framework/global/modularity/ioc.h"
#include "framework/global/async/notification.h"

namespace au::effects {
//! NOTE while the amplify window is open it tells how loud the sound would get, so the drawn wave can follow
class IGainPreview : MODULE_GLOBAL_EXPORT_INTERFACE
{
    INTERFACE_ID(IGainPreview)

public:
    virtual ~IGainPreview() = default;

    struct State {
        bool active = false;
        double gain = 1.0;
        double from = 0.0;
        double to = 0.0;
        std::vector<long long> tracks;
    };

    //! NOTE begin/end surround the whole effect, gain only counts between them
    virtual void begin(double from, double to, const std::vector<long long>& tracks) = 0;
    virtual void setGain(double gain) = 0;
    virtual void end() = 0;

    virtual const State& state() const = 0;
    virtual muse::async::Notification changed() const = 0;
};
}
