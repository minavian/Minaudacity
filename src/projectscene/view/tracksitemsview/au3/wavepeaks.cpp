/*
* Audacity: A Digital Audio Editor
*/
#include "wavepeaks.h"

#include <QBuffer>
#include <QImage>
#include <QPainter>

#include <algorithm>
#include <chrono>
#include <cmath>
#include <functional>
#include <limits>
#include <mutex>
#include <vector>

#include "au3wrap/internal/domaccessor.h"
#include "au3-mixer/Envelope.h"
#include "au3-project-history/UndoManager.h"
#include "au3-track/UndoTracks.h"
#include "au3-wave-track/Sequence.h"

#include "WaveformPainter.h"

using namespace au::projectscene;

static constexpr int MAX_LEVEL = 24;

static std::shared_ptr<WaveClip> findClip(const std::shared_ptr<au::project::IAudacityProject>& project, qlonglong trackId,
                                          qlonglong itemId)
{
    if (!project) {
        return nullptr;
    }

    auto* au3Project = reinterpret_cast<au::au3::Au3Project*>(project->au3ProjectPtr());
    WaveTrack* track = au3Project ? au::au3::DomAccessor::findWaveTrack(*au3Project, TrackId(trackId)) : nullptr;
    return track ? au::au3::DomAccessor::findWaveClip(track, static_cast<int64_t>(itemId)) : nullptr;
}

WavePeaks::WavePeaks(QObject* parent)
    : QObject(parent), muse::Contextable(muse::iocCtxForQmlObject(this))
{
}

void WavePeaks::init()
{
    spectrogramService()->trackSpectrogramConfigurationChanged().onReceive(this, [this](int trackId) {
        emit spectrogramSettingsChanged(trackId);
    }, muse::async::Asyncable::Mode::SetReplace);
}

QVariantMap WavePeaks::info(qlonglong trackId, qlonglong itemId) const
{
    const std::shared_ptr<WaveClip> clip = findClip(globalContext()->currentProject(), trackId, itemId);
    if (!clip) {
        return {};
    }

    const Envelope& envelope = clip->GetEnvelope();
    QVariantList points;
    for (size_t i = 0; i < envelope.GetNumberOfPoints(); ++i) {
        const EnvPoint& point = envelope[int(i)];
        points << QVariant(QVariantList { point.GetT(), point.GetVal() });
    }

    return {
        { "rate", clip->GetRate() },
        { "stretch", clip->GetStretchRatio() },
        { "trim", clip->GetTrimLeft() },
        { "channels", int(clip->NChannels()) },
        { "samples", double(clip->GetSequence(0)->GetNumSamples().as_long_long() + qlonglong(clip->GetAppendBufferLen(0))) },
        { "version", WaveformPainter::Get(*clip).Version() },
        { "envelope", points },
    };
}

QByteArray WavePeaks::tile(qlonglong trackId, qlonglong itemId, int channel, int level, qlonglong index) const
{
    const std::shared_ptr<WaveClip> clip = findClip(globalContext()->currentProject(), trackId, itemId);
    if (!clip || channel < 0 || channel >= int(clip->NChannels()) || level < 0 || level > MAX_LEVEL || index < 0) {
        return {};
    }

    WaveDataCache* cache = WaveformPainter::Get(*clip).DataCache(size_t(channel));
    if (!cache) {
        return {};
    }

    const int64_t samplesPerColumn = int64_t(1) << level;

    GraphicsDataCacheKey key;
    key.PixelsPerSecond = cache->GetScaledSampleRate() / double(samplesPerColumn);
    key.FirstSample = int64_t(index) * samplesPerColumn * WaveDataCache::CacheElementWidth;

    const WaveCacheElement* element = cache->PerformLookup(key);
    if (!element) {
        return {};
    }

    auto pack = [](float value) {
        return qint16(std::lround(std::clamp(value / 2.0f, -1.0f, 1.0f) * 32767.0f)); // room up to 2.0, clipped parts stay visible
    };

    const int columns = int(element->AvailableColumns);
    QByteArray result(columns * 3 * int(sizeof(qint16)), Qt::Uninitialized);
    auto* out = reinterpret_cast<qint16*>(result.data());
    for (int i = 0; i < columns; ++i) {
        const WaveDisplayColumn& column = element->Data[size_t(i)];
        *out++ = pack(column.min);
        *out++ = pack(column.max);
        *out++ = pack(column.rms);
    }
    return result;
}

QVariantMap WavePeaks::fresh(qlonglong trackId, qlonglong itemId, double fromSample, int level) const
{
    static constexpr int64_t MAX_SAMPLES = 1 << 18; // more than that is loaded as tiles

    const std::shared_ptr<WaveClip> clip = findClip(globalContext()->currentProject(), trackId, itemId);
    if (!clip || level < 0 || level > MAX_LEVEL) {
        return {};
    }

    // audio thread holds it while it adds samples, the page asks again on its next frame
    const std::unique_lock lock(Sequence::RecordingMutex(), std::try_to_lock);
    if (!lock.owns_lock()) {
        return {};
    }

    const size_t channels = clip->NChannels();
    int64_t total = std::numeric_limits<int64_t>::max();
    for (size_t channel = 0; channel < channels; ++channel) {
        total
            = std::min(total,
                       int64_t(clip->GetSequence(channel)->GetNumSamples().as_long_long()) + int64_t(clip->GetAppendBufferLen(channel)));
    }

    const int64_t step = int64_t(1) << level;
    const int64_t from = std::max(int64_t(std::max(0.0, fromSample)), total - MAX_SAMPLES) / step * step;
    const int64_t count = std::max<int64_t>(0, total - from);

    auto pack = [](float value) { return int(std::lround(std::clamp(value / 2.0f, -1.0f, 1.0f) * 32767.0f)); };

    QVariantList peaks;
    std::vector<float> samples;
    samples.resize(size_t(count));
    for (size_t channel = 0; channel < channels && count > 0; ++channel) {
        const Sequence* sequence = clip->GetSequence(channel);
        const int64_t stored = sequence->GetNumSamples().as_long_long();

        const int64_t old = std::clamp<int64_t>(stored - from, 0, count);
        if (old > 0) {
            sequence->Get(reinterpret_cast<samplePtr>(samples.data()), floatSample, from, size_t(old), false);
        }
        if (old < count) {
            const sampleFormat format = sequence->GetSampleFormats().Stored();
            SamplesToFloats(clip->GetAppendBuffer(channel) + size_t(from + old - stored) * SAMPLE_SIZE(format), format,
                            samples.data() + old, size_t(count - old));
        }

        QVariantList columns;
        for (int64_t start = 0; start < count; start += step) {
            const int64_t end = std::min(count, start + step);
            float low = samples[size_t(start)], high = low, power = 0.0f;
            for (int64_t i = start; i < end; ++i) {
                const float value = samples[size_t(i)];
                low = std::min(low, value);
                high = std::max(high, value);
                power += value * value;
            }
            columns << pack(low) << pack(high) << pack(std::sqrt(power / float(end - start)));
        }
        peaks << QVariant(columns);
    }

    return { { "from", double(from) }, { "samples", double(total) }, { "peaks", peaks } };
}

QByteArray WavePeaks::spectrogram(qlonglong trackId, qlonglong itemId, int channel, int zoomLevel, qlonglong index, int height) const
{
    static constexpr int WIDTH = 512;

    const std::shared_ptr<WaveClip> clip = findClip(globalContext()->currentProject(), trackId, itemId);
    if (!clip || channel < 0 || channel >= int(clip->NChannels()) || height < 1 || height > 4096 || std::abs(zoomLevel) > 24) {
        return {};
    }

    const double zoom = std::pow(2.0, zoomLevel);
    const double start = clip->GetPlayStartTime() - clip->GetTrimLeft() + double(index) * WIDTH / zoom;

    // painter begins at the visible start of the clip
    const int left = std::max(0, int(std::lround((clip->GetPlayStartTime() - start) * zoom)));

    QImage image(WIDTH, height, QImage::Format_RGB32);
    image.fill(Qt::black);
    if (left < WIDTH) {
        QPainter painter(&image);
        painter.translate(left, 0);
        const spectrogram::ClipChannelInfo channelInfo { int(itemId), int(trackId), channel, 0, WIDTH - left };
        const spectrogram::ViewInfo viewInfo { double(height), start, start + WIDTH / zoom, zoom };
        spectrogramPainter()->paintClipChannel(painter, channelInfo, viewInfo, spectrogram::SelectionInfo {});
    }

    QByteArray data;
    QBuffer buffer(&data);
    buffer.open(QIODevice::WriteOnly);
    image.save(&buffer, "BMP");
    return data;
}

static void visitStep(const std::shared_ptr<au::project::IAudacityProject>& project, int step,
                      const std::function<void(const UndoStackElem&, const TrackList&)>& visit)
{
    auto* au3Project = project ? reinterpret_cast<au::au3::Au3Project*>(project->au3ProjectPtr()) : nullptr;
    if (!au3Project) {
        return;
    }

    UndoManager& steps = UndoManager::Get(*au3Project);
    const size_t count = steps.GetNumStates();
    if (step >= int(count)) {
        return;
    }

    steps.VisitStates([&](const UndoStackElem& state) {
        if (const TrackList* tracks = UndoTracks::Find(state)) {
            visit(state, *tracks);
        }
    }, step < 0 ? 0 : size_t(step), step < 0 ? count : size_t(step) + 1);
}

QVariantList WavePeaks::steps() const
{
    QVariantList result;
    visitStep(globalContext()->currentProject(), -1, [&](const UndoStackElem& state, const TrackList& tracks) {
        double end = 0.0;
        int count = 0;
        for (const WaveTrack* track : tracks.Any<const WaveTrack>()) {
            end = std::max(end, track->GetEndTime());
            ++count;
        }
        const auto time = std::chrono::duration_cast<std::chrono::milliseconds>(state.time.time_since_epoch()).count();
        result << QVariant(QVariantMap { { "end", end }, { "tracks", count }, { "time", double(time) } });
    });
    return result;
}

QVariantList WavePeaks::past(int step, double seconds, int columns) const
{
    if (step < 0 || !(seconds > 0.0) || columns < 1 || columns > 4096) {
        return {};
    }

    QVariantList result;
    visitStep(globalContext()->currentProject(), step, [&](const UndoStackElem&, const TrackList& tracks) {
        for (const WaveTrack* track : tracks.Any<const WaveTrack>()) {
            std::vector<float> loud(size_t(columns), 0.0f);
            for (const auto& clip : track->Intervals()) {
                const double start = clip->GetPlayStartTime(), end = clip->GetPlayEndTime(), from = start - clip->GetTrimLeft();
                const double rate = clip->GetRate() / clip->GetStretchRatio();
                const int level = std::clamp(int(std::floor(std::log2(std::max(1.0, seconds / columns * rate)))), 0, MAX_LEVEL);
                const double perColumn = double(int64_t(1) << level), perTile = perColumn * WaveDataCache::CacheElementWidth;
                const auto first = int64_t((start - from) * rate / perTile), last = int64_t((end - from) * rate / perTile);
                const Envelope& envelope = clip->GetEnvelope();

                for (size_t channel = 0; channel < clip->NChannels(); ++channel) {
                    WaveDataCache cache(*clip, int(channel));
                    for (int64_t tile = first; tile <= last; ++tile) {
                        const WaveCacheElement* element = cache.PerformLookup({ rate / perColumn, int64_t(double(tile) * perTile) });
                        if (!element) {
                            break;
                        }
                        for (size_t i = 0; i < element->AvailableColumns; ++i) {
                            const double time = from + (double(tile) * perTile + (double(i) + 0.5) * perColumn) / rate;
                            const auto column = int64_t(time / seconds * columns);
                            if (time < start || time > end || column < 0 || column >= columns) {
                                continue;
                            }
                            const WaveDisplayColumn& peak = element->Data[i];
                            const float value = std::max(std::abs(peak.min), std::abs(peak.max)) * float(envelope.GetValue(time));
                            loud[size_t(column)] = std::max(loud[size_t(column)], value);
                        }
                    }
                }
            }

            QVariantList peaks;
            peaks.reserve(columns);
            for (const float value : loud) {
                peaks << std::round(std::min(value, 2.0f) * 1000.0) / 1000.0;
            }
            result << QVariant(QVariantMap { { "id", int(TrackId(track->GetId())) }, { "peaks", peaks } });
        }
    });
    return result;
}

double WavePeaks::frequencyToY(int trackId, double frequency, double height) const
{
    return spectrogramService()->frequencyToY(trackId, frequency, height);
}
