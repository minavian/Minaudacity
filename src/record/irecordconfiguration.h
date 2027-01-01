/*
* Audacity: A Digital Audio Editor
*/
#pragma once

#include <string>
#include <vector>

#include "global/modularity/imoduleinterface.h"
#include "global/async/notification.h"
#include "draw/types/color.h"

namespace au::record {
struct Microphone {
    std::string id;
    std::string name;
};

class IRecordConfiguration : MODULE_GLOBAL_INTERFACE
{
    INTERFACE_ID(IRecordConfiguration)

public:
    virtual ~IRecordConfiguration() = default;

    virtual bool isMicMeteringOn() const = 0;
    virtual void setIsMicMeteringOn(bool enable) = 0;
    virtual muse::async::Notification isMicMeteringOnChanged() const = 0;

    virtual bool isInputMonitoringOn() const = 0;
    virtual void setIsInputMonitoringOn(bool enable) = 0;
    virtual muse::async::Notification isInputMonitoringOnChanged() const = 0;

    //! NOTE what the computer plays goes on its own track next to the voice
    virtual bool isSystemSoundOn() const = 0;
    virtual void setIsSystemSoundOn(bool enable) = 0;
    virtual muse::async::Notification isSystemSoundOnChanged() const = 0;

    //! NOTE a second microphone records at the same time, on its own track. This is its id, empty is off
    virtual std::string secondMicrophone() const = 0;
    virtual void setSecondMicrophone(const std::string& id) = 0;
    virtual muse::async::Notification secondMicrophoneChanged() const = 0;
    //! NOTE the ones it can be right now, w/o the one that is used already
    virtual std::vector<Microphone> secondMicrophones() const = 0;

    virtual double leadInTimeDuration() const = 0;
    virtual void setLeadInTimeDuration(double seconds) = 0;
    virtual muse::async::Notification leadInTimeDurationChanged() const = 0;

    virtual double crossfadeDuration() const = 0;
    virtual void setCrossfadeDuration(double milliseconds) = 0;
    virtual muse::async::Notification crossfadeDurationChanged() const = 0;
};
}
