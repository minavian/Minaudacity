/*
* Audacity: A Digital Audio Editor
*/
#pragma once

#include <QByteArray>
#include <QObject>
#include <QVariantMap>

#include "async/asyncable.h"
#include "modularity/ioc.h"
#include "context/iglobalcontext.h"
#include "spectrogram/internal/ispectrogrampainter.h"
#include "spectrogram/ispectrogramservice.h"

namespace au::projectscene {
//! NOTE hands the waveform peaks of a clip to the web interface, which does the drawing
class WavePeaks : public QObject, public muse::async::Asyncable, public muse::Contextable
{
    Q_OBJECT

    muse::ContextInject<context::IGlobalContext> globalContext{ this };
    muse::ContextInject<spectrogram::ISpectrogramPainter> spectrogramPainter{ this };
    muse::ContextInject<spectrogram::ISpectrogramService> spectrogramService{ this };

public:
    explicit WavePeaks(QObject* parent = nullptr);

    Q_INVOKABLE void init();

    Q_INVOKABLE QVariantMap info(qlonglong trackId, qlonglong itemId) const;

    // 256 columns of int16 min, max, rms, each column is 2^level samples
    Q_INVOKABLE QByteArray tile(qlonglong trackId, qlonglong itemId, int channel, int level, qlonglong index) const;

    // newest part of a recording, straight from the audio thread's buffer, same columns as tile()
    Q_INVOKABLE QVariantMap fresh(qlonglong trackId, qlonglong itemId, double fromSample, int level) const;

    // bmp, 512 px wide, 2^zoomLevel px per second, tiles count from the untrimmed start of the clip
    Q_INVOKABLE QByteArray spectrogram(qlonglong trackId, qlonglong itemId, int channel, int zoomLevel, qlonglong index, int height) const;

    //! NOTE for the history page: how long the sound was after every step and when that was, the first one is the project as it was opened
    Q_INVOKABLE QVariantList steps() const;
    // how loud every track was after a step, in as many columns as asked for over that many seconds
    Q_INVOKABLE QVariantList past(int step, double seconds, int columns) const;

    Q_INVOKABLE double frequencyToY(int trackId, double frequency, double height) const;

signals:
    void spectrogramSettingsChanged(int trackId);
};
}
