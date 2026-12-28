/*
 * Audacity: A Digital Audio Editor
 */
#pragma once

#include <QPointer>
#include <QQuickItem>
#include <QUrl>
#include <qqmlintegration.h>

#include <memory>

#include "framework/global/modularity/ioc.h"
#include "framework/global/iglobalconfiguration.h"

namespace au::appshell {
class WebBridge;

//! NOTE webview2 as a child window over the main window, the whole interface lives in it
//! page + waveform data are served from memory, nothing goes to the network
class WebView : public QQuickItem
{
    Q_OBJECT
    QML_ELEMENT

    Q_PROPERTY(au::appshell::WebBridge * bridge READ bridge WRITE setBridge NOTIFY bridgeChanged)
    Q_PROPERTY(QObject * waves READ waves WRITE setWaves NOTIFY wavesChanged)
    Q_PROPERTY(double zoom READ zoom WRITE setZoom NOTIFY zoomChanged)
    //! size of the window to the pixel, and the size the page got in pixels of the screen, "width height"
    Q_PROPERTY(QSizeF frame READ frame WRITE setFrame NOTIFY frameChanged)
    Q_PROPERTY(QString pixels READ pixels NOTIFY pixelsChanged)
    Q_PROPERTY(double ratio READ ratio NOTIFY pixelsChanged)
    Q_PROPERTY(bool shown READ shown NOTIFY shownChanged)
    Q_PROPERTY(QString error READ error NOTIFY errorChanged)

    muse::GlobalInject<muse::IGlobalConfiguration> globalConfiguration;

public:
    explicit WebView(QQuickItem* parent = nullptr);
    ~WebView() override;

    WebBridge* bridge() const;
    void setBridge(WebBridge* bridge);

    QObject* waves() const;
    void setWaves(QObject* waves);

    double zoom() const;
    void setZoom(double zoom);

    QSizeF frame() const;
    void setFrame(const QSizeF& frame);

    QString pixels() const;
    double ratio() const;
    bool shown() const;
    Q_INVOKABLE void reveal();
    //! what the exe plays at the next start before the page is there. words undefined leaves those from last time
    Q_INVOKABLE void keepFirst(const QString& colors, const QVariant& words) const;

    QString error() const;

    Q_INVOKABLE void focusPage();

    //! how much of the window is past the edge of the screen, the page asks again when it is a new one
    Q_INVOKABLE void tellCut(bool again = false);

    Q_INVOKABLE void toggleMaximized();

signals:
    void bridgeChanged();
    void wavesChanged();
    void zoomChanged();
    void frameChanged();
    void pixelsChanged();
    void shownChanged();
    void errorChanged();

protected:
    void componentComplete() override;
    void geometryChange(const QRectF& newGeometry, const QRectF& oldGeometry) override;
    void itemChange(ItemChange change, const ItemChangeData& data) override;

private:
    struct Impl;

    void createWhenReady();
    void keepNormalPlace();
    void updateBounds();
    void setError(const QString& error);

    QByteArray resource(const QUrl& url, QByteArray& contentType, int& status) const;

    std::unique_ptr<Impl> m_impl;
    QPointer<WebBridge> m_bridge;
    QPointer<QObject> m_waves;
    QPointer<QQuickWindow> m_watchedWindow;
    double m_zoom = 1.0;
    QSizeF m_frame;
    QString m_pixels;
    QString m_cut;
    bool m_shown = false;
    double m_ratio = 1.0;
    QString m_error;
    bool m_started = false;
};
}
