/*
* Audacity: A Digital Audio Editor
*/
#include "au3audiomodule.h"

#include "framework/global/modularity/ioc.h"

#include "au3-audio-devices/AudioIOBase.h"
#include "au3-audio-devices/DeviceManager.h"

#include "internal/au3audioengine.h"
#include "internal/au3audiodrivercontroller.h"

#if defined(Q_OS_MAC)
#include "internal/platform/macos/macossystemaudiodeviceslistener.h"
#elif defined(Q_OS_WIN)
#include "internal/platform/windows/windowssystemaudiodeviceslistener.h"
#elif defined(AU_AU3AUDIO_HAS_UDEV)
#include "internal/platform/linux/linuxsystemaudiodeviceslistener.h"
#else
#include "internal/platform/stub/stubsystemaudiodeviceslistener.h"
#endif

using namespace au::au3audio;
using namespace muse::modularity;

static const std::string mname("au3audio");

std::string Au3AudioModule::moduleName() const
{
    return mname;
}

void Au3AudioModule::registerExports()
{
    m_audioEngine = std::make_shared<Au3AudioEngine>();
    m_audioDriverController = std::make_shared<Au3AudioDriverController>();

#if defined(Q_OS_MAC)
    m_systemAudioDevicesListener = std::make_shared<MacosSystemAudioDevicesListener>();
#elif defined(Q_OS_WIN)
    m_systemAudioDevicesListener = std::make_shared<WindowsSystemAudioDevicesListener>();
#elif defined(AU_AU3AUDIO_HAS_UDEV)
    m_systemAudioDevicesListener = std::make_shared<LinuxSystemAudioDevicesListener>();
#else
    m_systemAudioDevicesListener = std::make_shared<StubSystemAudioDevicesListener>();
#endif

    globalIoc()->registerExport<audio::IAudioEngine>(mname, m_audioEngine);
    globalIoc()->registerExport<audio::IAudioDriverController>(mname, m_audioDriverController);
    globalIoc()->registerExport<ISystemAudioDevicesListener>(mname, m_systemAudioDevicesListener);
}

void Au3AudioModule::onInit(const muse::IApplication::RunMode& mode)
{
#ifdef Q_OS_WIN
    // windows takes half a second to find the devices, the window opens meanwhile. whoever needs them sooner waits for it
    if (mode == muse::IApplication::RunMode::GuiApp) {
        AudioIOBase::sFinishStart = [this]() { startAudio(); };
        m_devices = std::async(std::launch::async, &DeviceManager::Prepare);
        return;
    }
#endif
    startAudio();
}

void Au3AudioModule::startAudio()
{
    if (m_devices.valid()) {
        m_devices.get();
    }
    m_audioEngine->init();
    DeviceManager::Prepared();
    m_audioDriverController->init();
    m_systemAudioDevicesListener->startListening();
}

void Au3AudioModule::onDeinit()
{
    AudioIOBase::FinishStart();
    m_systemAudioDevicesListener->stopListening();
    m_audioEngine->deinit();
}
