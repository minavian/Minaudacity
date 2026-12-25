/*
 * Audacity: A Digital Audio Editor
 */
#include "noisereductioneffect.h"
#include "noisereductionviewmodel.h"

#include "log.h"

using namespace au::effects;

NoiseReductionViewModel::NoiseReductionViewModel(QObject* parent, int instanceId)
    : BuiltinEffectModel{parent, instanceId}
{
}

void NoiseReductionViewModel::doReload()
{
    emit isApplyAllowedChanged();
    emit reductionChanged();
    emit sensitivityChanged();
    emit frequencySmoothingBandsChanged();
    emit reductionModeChanged();
}

int NoiseReductionViewModel::reduction() const
{
    return settings<NoiseReductionSettings>().mNoiseGain;
}

void NoiseReductionViewModel::setReduction(int newReduction)
{
    if (reduction() == newReduction) {
        return;
    }
    modifySettings<NoiseReductionSettings>([&](EffectSettings& settings) {
        settings.cast<NoiseReductionSettings>()->mNoiseGain = newReduction;
    });
    emit reductionChanged();
}

int NoiseReductionViewModel::reductionMin() const
{
    return NoiseReductionEffect::noiseGain.min;
}

int NoiseReductionViewModel::reductionMax() const
{
    return NoiseReductionEffect::noiseGain.max;
}

double NoiseReductionViewModel::sensitivity() const
{
    return settings<NoiseReductionSettings>().mNewSensitivity;
}

void NoiseReductionViewModel::setSensitivity(double newSensitivity)
{
    if (muse::is_equal(sensitivity(), newSensitivity)) {
        return;
    }
    modifySettings<NoiseReductionSettings>([&](EffectSettings& settings) {
        settings.cast<NoiseReductionSettings>()->mNewSensitivity = newSensitivity;
    });
    emit sensitivityChanged();
}

double NoiseReductionViewModel::sensitivityMin() const
{
    return NoiseReductionEffect::sensitivity.min;
}

double NoiseReductionViewModel::sensitivityMax() const
{
    return NoiseReductionEffect::sensitivity.max;
}

int NoiseReductionViewModel::frequencySmoothingBands() const
{
    return static_cast<int>(settings<NoiseReductionSettings>().mFreqSmoothingBands);
}

void NoiseReductionViewModel::setFrequencySmoothingBands(int newFrequencySmoothingBands)
{
    if (frequencySmoothingBands() == newFrequencySmoothingBands) {
        return;
    }
    modifySettings<NoiseReductionSettings>([&](EffectSettings& settings) {
        settings.cast<NoiseReductionSettings>()->mFreqSmoothingBands = static_cast<double>(newFrequencySmoothingBands);
    });
    emit frequencySmoothingBandsChanged();
}

int NoiseReductionViewModel::frequencySmoothingBandsMin()
{
    return NoiseReductionEffect::frequencySmoothingBands.min;
}

int NoiseReductionViewModel::frequencySmoothingBandsMax() const
{
    return NoiseReductionEffect::frequencySmoothingBands.max;
}

int NoiseReductionViewModel::reductionMode() const
{
    return settings<NoiseReductionSettings>().mNoiseReductionChoice;
}

void NoiseReductionViewModel::setReductionMode(int mode)
{
    if (reductionMode() == mode) {
        return;
    }
    modifySettings<NoiseReductionSettings>([&](EffectSettings& settings) {
        settings.cast<NoiseReductionSettings>()->mNoiseReductionChoice = static_cast<NoiseReductionChoice>(mode);
    });
    emit reductionModeChanged();
}

bool NoiseReductionViewModel::isApplyAllowed() const
{
    const auto& fx = effect<NoiseReductionEffect>();
    return fx.mStatistics != nullptr;
}

QVariantMap NoiseReductionViewModel::findNoise() const
{
    const auto quiet = effect<NoiseReductionEffect>().quietest();
    if (!quiet) {
        return {};
    }
    return { { "from", quiet->from }, { "to", quiet->to }, { "clear", quiet->clear } };
}

QString NoiseReductionViewModel::learnFrom(double from, double to)
{
    auto& fx = effect<NoiseReductionEffect>();
    const double t0 = fx.mT0;
    const double t1 = fx.mT1;
    fx.mT0 = from;
    fx.mT1 = to;
    learn();
    fx.mT0 = t0;
    fx.mT1 = t1;
    return QString::fromStdString(fx.GetLastError());
}

void NoiseReductionViewModel::getNoiseProfile()
{
    const bool success = learn();
    const auto& fx = effect<NoiseReductionEffect>();
    if (!fx.GetLastError().empty()) {
        success ? interactive()->warningSync(muse::trc("effects/noisereduction", "Warning"), fx.GetLastError())
        : interactive()->errorSync(muse::trc("effects/noisereduction", "Error"), fx.GetLastError());
    }
}

bool NoiseReductionViewModel::learn()
{
    const std::shared_ptr<EffectInstance> instance = instancesRegister()->instanceById(instanceId());
    IF_ASSERT_FAILED(instance) {
        return false;
    }

    const auto wasAllowed = isApplyAllowed();
    modifySettings<NoiseReductionSettings>([&](EffectSettings& settings) {
        settings.cast<NoiseReductionSettings>()->mDoProfile = true;
    });

    auto& fx = effect<NoiseReductionEffect>();
    auto success = false;

    modifySettings<NoiseReductionSettings>([&](EffectSettings& settings) {
        fx.ResetLastError();
        success = fx.Process(*instance, settings);
    });

    if (isApplyAllowed() != wasAllowed) {
        emit isApplyAllowedChanged();
    }
    return success;
}
