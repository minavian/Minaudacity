/*
 * Audacity: A Digital Audio Editor
 */
#include "effectsproviderinitializer.h"

namespace au::effects {
void EffectsProviderInitializer::callAfterSplashScreen()
{
    static bool effectsProviderInitialized = false;
    if (effectsProviderInitialized) {
        return;
    }
    effectsProvider()->initOnce(iocContext(), *interactive(), *registerAudioPluginsScenario());
    effectsProviderInitialized = true;
}

void EffectsProviderInitializer::askAboutNewPlugins()
{
    static bool asked = false;
    if (asked) {
        return;
    }
    asked = true;
    effectsProvider()->validateNewPlugins(iocContext(), *interactive(), *registerAudioPluginsScenario());
}
} // namespace au::effects
