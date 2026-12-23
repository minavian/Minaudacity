/*
* Audacity: A Digital Audio Editor
*/
#include "wavepeaks.h"

#include <QBuffer>
#include <QImage>
#include <QPainter>

#include <algorithm>
#include <cmath>

#include "au3wrap/internal/domaccessor.h"
#include "au3-mixer/Envelope.h"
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
    return track ? au::au3::DomAccessor::findWaveClip(track, itemId) : nullptr;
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

double WavePeaks::frequencyToY(int trackId, double frequency, double height) const
{
    return spectrogramService()->frequencyToY(trackId, frequency, height);
}
