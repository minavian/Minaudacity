/*
 * Audacity: A Digital Audio Editor
 */
#include "graphiceqviewmodel.h"

#include "graphiceq.h"
#include "graphiceqbandsmodel.h"

#include "au3-fft/FFT.h"
#include "au3-wave-track/WaveTrack.h"

#include "log.h"

#include <algorithm>
#include <cmath>
#include <vector>

namespace au::effects {
GraphicEqViewModel::GraphicEqViewModel(QObject* parent, int instanceId)
    : BuiltinEffectModel{parent, instanceId}, mBandsModel(new GraphicEqBandsModel(this, effect<GraphicEq>()))
{
}

void GraphicEqViewModel::doReload()
{
    mBandsModel->reload();
    emit bandsModelChanged();
}

GraphicEqBandsModel* GraphicEqViewModel::bandsModel() const
{
    return mBandsModel;
}

double GraphicEqViewModel::minDbGain() const
{
    return EqualizationBandSliders::minDbGain;
}

double GraphicEqViewModel::maxDbGain() const
{
    return EqualizationBandSliders::maxDbGain;
}

QVariantList GraphicEqViewModel::soundOf(double from, double to) const
{
    constexpr int BARS = 62;            // two for every band
    constexpr size_t SIZE = 8192;
    constexpr int MOST = 160;           // longer sounds are read here and there

    const auto& fx = effect<GraphicEq>();
    const auto tracks = fx.inputTracks();
    if (!tracks) {
        return {};
    }
    if (from < 0.0) {
        from = fx.mT0;
        to = fx.mT1;
    }

    std::vector<double> power(BARS, 0.0);
    std::vector<float> in(SIZE);
    std::vector<float> out(SIZE);
    int read = 0;

    for (const auto track : tracks->Selected<const WaveTrack>()) {
        const double rate = track->GetRate();
        const double length = SIZE / rate;
        const int count = std::clamp(static_cast<int>((to - from) / length), 1, MOST);
        const double step = (to - from) / count;
        for (const auto channel : track->Channels()) {
            for (int n = 0; n < count; ++n) {
                sampleCount within = 0;
                const auto start = track->TimeToLongSamples(std::max(0.0, from + (n + 0.5) * step - length / 2));
                if (!channel->GetFloats(in.data(), start, SIZE, FillFormat::fillZero, false, &within) || within == 0) {
                    continue;
                }
                for (size_t i = 0; i < SIZE; ++i) {
                    in[i] *= static_cast<float>(0.5 - 0.5 * std::cos(2.0 * M_PI * i / SIZE));
                }
                PowerSpectrum(SIZE, in.data(), out.data());
                ++read;
                for (int i = 0; i < BARS; ++i) {
                    // ten bands for ten times the frequency, the first one is 20 hz
                    const double mid = 20.0 * std::pow(10.0, ((i + 0.5) / 2.0 - 0.5) / 10.0);
                    const double low = mid * std::pow(10.0, -0.025) / rate * SIZE;
                    const double high = mid * std::pow(10.0, 0.025) / rate * SIZE;
                    if (high >= SIZE / 2 - 1) {
                        break;
                    }
                    const int a = static_cast<int>(std::ceil(low));
                    const int b = static_cast<int>(std::floor(high));
                    double sum = 0.0;
                    if (b - a < 2) {
                        const double at = (low + high) / 2.0;
                        const int k = static_cast<int>(at);
                        sum = (out[k] + (out[k + 1] - out[k]) * (at - k)) * (high - low);
                    } else {
                        for (int k = a; k <= b; ++k) {
                            sum += out[k];
                        }
                        sum *= (high - low) / (b - a + 1);
                    }
                    power[i] += sum;
                }
            }
        }
    }
    if (read == 0) {
        return {};
    }

    QVariantList result;
    for (const double p : power) {
        result << 10.0 * std::log10(p / read + 1e-12);
    }
    return result;
}
}
