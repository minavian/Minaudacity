/*
 * Audacity: A Digital Audio Editor
 */
#include "webview.h"

#include <QBuffer>
#include <QDir>
#include <QDropEvent>
#include <QFile>
#include <QFileInfo>
#include <QGuiApplication>
#include <QMimeData>
#include <QQuickWindow>
#include <QQmlComponent>
#include <QQmlContext>
#include <QQmlEngine>
#include <QThread>
#include <QScreen>
#include <QStandardPaths>
#include <QTimer>
#include <QUrl>
#include <QUrlQuery>
#include <QHash>
#include <QPointer>
#include <QWindow>
#include <functional>

#include <QtWebChannelQuick/qqmlwebchannel.h>
#include <QtWebEngineCore/qwebenginecontextmenurequest.h>
#include <QtWebEngineCore/qwebengineloadinginfo.h>
#include <QtWebEngineCore/qwebenginenavigationrequest.h>
#include <QtWebEngineCore/qwebenginepermission.h>
#include <QtWebEngineCore/qwebengineurlrequestinfo.h>
#include <QtWebEngineCore/qwebengineurlrequestinterceptor.h>
#include <QtWebEngineCore/qwebengineurlrequestjob.h>
#include <QtWebEngineCore/qwebengineurlscheme.h>
#include <QtWebEngineCore/qwebengineurlschemehandler.h>
#include <QtWebEngineQuick/qquickwebengineprofile.h>
#include <QtWebEngineQuick/qtwebenginequickglobal.h>
#include <QtWebEngineQuick/private/qquickwebenginesettings_p.h>
#include <QtWebEngineQuick/private/qquickwebengineview_p.h>

#include "webbridge.h"
#include "weblink.h"
#include "startwindow.h"
#include "log.h"

using namespace au::appshell;

static const QString ORIGIN_HOST("ui.minaudacity.localhost");
static const QByteArray ORIGIN_SCHEME("mina");

void au::appshell::prepareWebEngine()
{
    QWebEngineUrlScheme scheme(ORIGIN_SCHEME);
    scheme.setSyntax(QWebEngineUrlScheme::Syntax::Host);
    scheme.setDefaultPort(QWebEngineUrlScheme::PortUnspecified);
    scheme.setFlags(QWebEngineUrlScheme::SecureScheme
                    | QWebEngineUrlScheme::LocalScheme
                    | QWebEngineUrlScheme::LocalAccessAllowed
                    | QWebEngineUrlScheme::CorsEnabled
                    | QWebEngineUrlScheme::FetchApiAllowed);
    QWebEngineUrlScheme::registerScheme(scheme);
    QtWebEngineQuick::initialize();
}

namespace {
class WebSchemeHandler final : public QWebEngineUrlSchemeHandler
{
public:
    using Fetch = std::function<QByteArray (const QUrl&, QByteArray&, int&)>;

    explicit WebSchemeHandler(Fetch fetch, QObject* parent = nullptr)
        : QWebEngineUrlSchemeHandler(parent), m_fetch(std::move(fetch)) {}

    void requestStarted(QWebEngineUrlRequestJob* job) override
    {
        const QUrl url = job->requestUrl();
        QByteArray type;
        int status = 200;
        QByteArray data = m_fetch(url, type, status);
        if (status != 200) {
            job->fail(status == 404 ? QWebEngineUrlRequestJob::UrlNotFound : QWebEngineUrlRequestJob::UrlInvalid);
            return;
        }
        auto* buffer = new QBuffer(job);
        buffer->setData(data);
        buffer->open(QIODevice::ReadOnly);
        job->setAdditionalResponseHeaders({ { "Cache-Control", "no-store" } });
        job->reply(type, buffer);
    }

private:
    Fetch m_fetch;
};

class WebRequestGuard final : public QWebEngineUrlRequestInterceptor
{
public:
    using QWebEngineUrlRequestInterceptor::QWebEngineUrlRequestInterceptor;

    void interceptRequest(QWebEngineUrlRequestInfo& info) override
    {
        const QUrl url = info.requestUrl();
        const QByteArray scheme = url.scheme().toLatin1();
        const bool local = scheme == ORIGIN_SCHEME && url.host() == ORIGIN_HOST;
        const bool internal = scheme == "blob" || scheme == "data" || scheme == "about";
        if (!local && !internal) {
            info.block(true);
        }
    }
};

static const QByteArray BRIDGE_SHIM
    =
        R"JS(
(function () {
  var listeners = [];
  var pending = [];
  var bridge = null;
  var webview = {
    postMessage: function (msg) {
      pending.push([JSON.stringify(msg), 0]);
      flush();
    },
    postMessageWithAdditionalObjects: function (msg, files) {
      pending.push([JSON.stringify(msg), files && files.length ? files.length : 0]);
      flush();
    },
    addEventListener: function (type, fn) {
      if (type === 'message' && typeof fn === 'function') listeners.push(fn);
    },
    removeEventListener: function (type, fn) {
      if (type !== 'message') return;
      var i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    },
    dispatchEvent: function (ev) {
      if (ev && ev.type === 'message') deliver(ev.data);
      return true;
    }
  };
  function deliver(data) {
    for (var i = 0; i < listeners.length; ++i) {
      try { listeners[i]({ data: data }); } catch (e) { console.error(e); }
    }
  }
  function flush() {
    if (!bridge) return;
    while (pending.length) {
      var item = pending.shift();
      bridge.post(item[0], item[1]);
    }
  }
  window.chrome = window.chrome || {};
  window.chrome.webview = webview;
  window.__minaIncoming = function (payload) {
    var data = payload;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch (e) { return; }
    }
    deliver(data);
  };
  if (typeof QWebChannel !== 'undefined' && typeof qt !== 'undefined' && qt.webChannelTransport) {
    new QWebChannel(qt.webChannelTransport, function (channel) {
      bridge = channel.objects.bridge;
      if (bridge && bridge.deliver) bridge.deliver.connect(window.__minaIncoming);
      flush();
    });
  }
})();
)JS";

static QByteArray bridgeScript()
{
    QFile channel(QStringLiteral(":/web/qwebchannel.js"));
    QByteArray script;
    if (channel.open(QIODevice::ReadOnly)) {
        script = channel.readAll();
    }
    script.append('\n');
    script.append(BRIDGE_SHIM);
    return script;
}

static QByteArray staticResource(const QString& path, QByteArray& contentType, int& status)
{
    static const QHash<QString, QByteArray> TYPES {
        { "html", "text/html; charset=utf-8" },
        { "css", "text/css; charset=utf-8" },
        { "js", "text/javascript; charset=utf-8" },
        { "svg", "image/svg+xml" },
        { "png", "image/png" },
        { "ttf", "font/ttf" },
        { "json", "application/json" },
        { "webm", "video/webm" }
    };
    contentType = TYPES.value(QFileInfo(path).suffix(), "application/octet-stream");
    const QString clean = path == "/" ? QStringLiteral("/index.html") : path;

    if (!clean.contains("..")) {
#ifdef MINAUDACITY_WEB_SOURCE_DIR
        QFile source(QString(MINAUDACITY_WEB_SOURCE_DIR) + clean);
        if (source.open(QIODevice::ReadOnly)) {
            return source.readAll();
        }
#endif
        QFile file(QStringLiteral(":/web") + clean);
        if (file.open(QIODevice::ReadOnly)) {
            return file.readAll();
        }
    }

    status = 404;
    contentType = "text/plain";
    return {};
}
}

class DropFilter final : public QObject
{
public:
    using QObject::QObject;
    std::function<void(QEvent*)> handle;

    bool eventFilter(QObject* watched, QEvent* event) override
    {
        if (handle) {
            handle(event);
        }
        return QObject::eventFilter(watched, event);
    }
};

struct WebView::Impl {
    QQuickWebEngineProfile* profile = nullptr;
    QQuickWebEngineView* view = nullptr;
    WebSchemeHandler* handler = nullptr;
    WebRequestGuard* guard = nullptr;
    QQmlWebChannel* channel = nullptr;
    WebLink* link = nullptr;
    DropFilter* dropFilter = nullptr;
    QStringList dropPaths;
};

WebView::WebView(QQuickItem* parent)
    : QQuickItem(parent), m_impl(std::make_unique<Impl>())
{
    setFlag(QQuickItem::ItemHasContents, false);
}

WebView::~WebView()
{
    if (m_watchedWindow && m_impl && m_impl->dropFilter) {
        m_watchedWindow->removeEventFilter(m_impl->dropFilter);
    }
    if (m_impl && m_impl->profile) {
        m_impl->profile->removeUrlSchemeHandler(m_impl->handler);
        delete m_impl->view;
        m_impl->view = nullptr;
        delete m_impl->profile;
        m_impl->profile = nullptr;
    }
}

void au::appshell::warmUpWebView()
{
}

WebBridge* WebView::bridge() const
{
    return m_bridge;
}

void WebView::setBridge(WebBridge* bridge)
{
    if (m_bridge == bridge) {
        return;
    }
    if (m_bridge) {
        disconnect(m_bridge, nullptr, this, nullptr);
    }
    m_bridge = bridge;
    if (m_bridge) {
        connect(m_bridge, &WebBridge::readyChanged, this, [this]() {
            if (startWindow.loaded && !m_shown) {
                startWindow.loaded(0.92f);
            }
        });
        connect(m_bridge, &WebBridge::outgoing, this, [this](const QString& json) {
            if (m_impl && m_impl->link) {
                emit m_impl->link->deliver(json);
            }
        });
    }
    emit bridgeChanged();
}

QObject* WebView::waves() const
{
    return m_waves;
}

void WebView::setWaves(QObject* waves)
{
    if (m_waves != waves) {
        m_waves = waves;
        emit wavesChanged();
    }
}

QString WebView::error() const
{
    return m_error;
}

void WebView::setError(const QString& error)
{
    LOGE() << error;
    m_error = error;
    emit errorChanged();
}

void WebView::focusPage()
{
    if (m_impl && m_impl->view) {
        m_impl->view->forceActiveFocus(Qt::MouseFocusReason);
    }
}

void WebView::keepNormalPlace()
{
}

void WebView::tellCut(bool again)
{
    if (!m_watchedWindow) {
        return;
    }
    QScreen* screen = m_watchedWindow->screen();
    if (!screen) {
        return;
    }
    QRect at = m_watchedWindow->geometry();
    const QRect work = screen->availableGeometry();
    const QRect full = screen->geometry();
    if (m_watchedWindow->windowStates().testFlag(Qt::WindowMaximized)
        || m_watchedWindow->windowStates().testFlag(Qt::WindowFullScreen)) {
        at = work;
    }
    const auto cutEdge = [&](int past, const QPoint& next) {
        return past > 0 && !QGuiApplication::screenAt(next) ? past : 0;
    };
    const int x = std::clamp((at.left() + at.right()) / 2, full.left(), full.right() - 1);
    const int y = std::clamp((at.top() + at.bottom()) / 2, full.top(), full.bottom() - 1);
    const QString now = QString("%1 %2 %3 %4")
                        .arg(cutEdge(work.left() - at.left(), QPoint(full.left() - 1, y)))
                        .arg(cutEdge(work.top() - at.top(), QPoint(x, full.top() - 1)))
                        .arg(cutEdge(at.right() - work.right(), QPoint(full.right(), y)))
                        .arg(cutEdge(at.bottom() - work.bottom(), QPoint(x, full.bottom())));
    if (again || m_cut != now) {
        m_cut = now;
        if (m_bridge) {
            m_bridge->emitToPage("cut", now);
        }
    }
}

void WebView::toggleMaximized()
{
    QWindow* window = this->window();
    if (!window) {
        return;
    }
    if (window->windowStates().testFlag(Qt::WindowMaximized)) {
        window->showNormal();
    } else {
        window->showMaximized();
    }
}

void WebView::componentComplete()
{
    QQuickItem::componentComplete();
    createWhenReady();
}

void WebView::geometryChange(const QRectF& newGeometry, const QRectF& oldGeometry)
{
    QQuickItem::geometryChange(newGeometry, oldGeometry);
    updateBounds();
}

void WebView::itemChange(ItemChange change, const ItemChangeData& data)
{
    QQuickItem::itemChange(change, data);
    if (change == ItemSceneChange) {
        createWhenReady();
    } else if (change == ItemDevicePixelRatioHasChanged) {
        updateBounds();
    }
}

double WebView::zoom() const
{
    return m_zoom;
}

void WebView::setZoom(double zoom)
{
    zoom = std::clamp(zoom, 0.5, 2.0);
    if (qFuzzyCompare(m_zoom, zoom)) {
        return;
    }
    m_zoom = zoom;
    updateBounds();
    emit zoomChanged();
}

QSizeF WebView::frame() const
{
    return m_frame;
}

void WebView::setFrame(const QSizeF& frame)
{
    if (m_frame == frame) {
        return;
    }
    m_frame = frame;
    updateBounds();
    emit frameChanged();
}

QString WebView::pixels() const
{
    return m_pixels;
}

double WebView::ratio() const
{
    return m_ratio;
}

bool WebView::shown() const
{
    return m_shown;
}

void WebView::reveal()
{
    if (m_shown || !m_impl || !m_impl->view) {
        return;
    }
    if (startWindow.loaded) {
        startWindow.loaded(1);
    }
    m_shown = true;
    updateBounds();
    focusPage();
    tellCut();
    emit shownChanged();
}

void WebView::keepFirst(const QString&, const QVariant&) const
{
}

QByteArray WebView::resource(const QUrl& url, QByteArray& contentType, int& status) const
{
    const QString path = url.path();

    if (path == "/__bridge.js") {
        contentType = "text/javascript; charset=utf-8";
        return bridgeScript();
    }

    if (path.startsWith("/wave/")) {
        contentType = "application/octet-stream";
        const QStringList parts = path.split('/', Qt::SkipEmptyParts);
        QByteArray tile;
        if (m_waves && parts.size() == 6) {
            const Qt::ConnectionType how = QThread::currentThread()
                                           == m_waves->thread() ? Qt::DirectConnection : Qt::BlockingQueuedConnection;
            QMetaObject::invokeMethod(m_waves, "tile", how, Q_RETURN_ARG(QByteArray, tile),
                                      Q_ARG(qlonglong, parts[1].toLongLong()), Q_ARG(qlonglong, parts[2].toLongLong()),
                                      Q_ARG(int, parts[3].toInt()), Q_ARG(int, parts[4].toInt()),
                                      Q_ARG(qlonglong, parts[5].toLongLong()));
        }
        return tile;
    }

    if (path.startsWith("/spectro/")) {
        contentType = "image/bmp";
        const QStringList parts = path.split('/', Qt::SkipEmptyParts);
        QByteArray image;
        if (m_waves && parts.size() == 7) {
            const Qt::ConnectionType how = QThread::currentThread()
                                           == m_waves->thread() ? Qt::DirectConnection : Qt::BlockingQueuedConnection;
            QMetaObject::invokeMethod(m_waves, "spectrogram", how, Q_RETURN_ARG(QByteArray, image),
                                      Q_ARG(qlonglong, parts[1].toLongLong()), Q_ARG(qlonglong, parts[2].toLongLong()),
                                      Q_ARG(int, parts[3].toInt()), Q_ARG(int, parts[4].toInt()),
                                      Q_ARG(qlonglong, parts[5].toLongLong()), Q_ARG(int, parts[6].toInt()));
        }
        return image;
    }

    QByteArray data = staticResource(path, contentType, status);
    if (status == 200 && (path == "/" || path == "/index.html")) {
        const QByteArray tag("<script src=\"/__bridge.js\"></script>");
        const int at = data.indexOf("<head>");
        if (at >= 0) {
            data.insert(at + 6, "\n" + tag);
        } else {
            data.prepend(tag);
        }
    }
    return data;
}

void WebView::updateBounds()
{
    if (!m_impl || !m_impl->view || !window()) {
        return;
    }
    m_impl->view->setX(0);
    m_impl->view->setY(0);
    m_impl->view->setWidth(width());
    m_impl->view->setHeight(height());
    m_impl->view->setZoomFactor(m_zoom);

    const qreal ratio = window()->effectiveDevicePixelRatio();
    const QSizeF frame = m_frame.isEmpty() ? QSizeF(window()->size()) : m_frame;
    const QString pixels = QString("%1 %2").arg(qRound(frame.width() * ratio)).arg(qRound(frame.height() * ratio));
    if (m_pixels != pixels || !qFuzzyCompare(m_ratio, ratio)) {
        m_pixels = pixels;
        m_ratio = ratio;
        emit pixelsChanged();
    }
}

void WebView::createWhenReady()
{
    if (m_started || !window() || !isComponentComplete()) {
        return;
    }
    m_started = true;
    m_watchedWindow = window();
    m_impl->dropFilter = new DropFilter(this);
    m_impl->dropFilter->handle = [this](QEvent* event) {
        if (event->type() != QEvent::Drop && event->type() != QEvent::DragEnter && event->type() != QEvent::DragMove) {
            return;
        }
        auto* drop = static_cast<QDropEvent*>(event);
        const QMimeData* mime = drop->mimeData();
        if (!mime || !mime->hasUrls()) {
            return;
        }
        QStringList paths;
        for (const QUrl& url : mime->urls()) {
            if (url.isLocalFile()) {
                paths << QDir::fromNativeSeparators(url.toLocalFile());
            }
        }
        if (!paths.isEmpty()) {
            m_impl->dropPaths = paths;
        }
    };
    m_watchedWindow->installEventFilter(m_impl->dropFilter);

    connect(m_watchedWindow, &QWindow::activeChanged, this, [this]() {
        if (m_watchedWindow && m_watchedWindow->isActive()) {
            focusPage();
        }
    });
    connect(m_watchedWindow, &QWindow::xChanged, this, [this]() { tellCut(); });
    connect(m_watchedWindow, &QWindow::yChanged, this, [this]() { tellCut(); });
    connect(m_watchedWindow, &QWindow::widthChanged, this, [this]() { tellCut(); updateBounds(); });
    connect(m_watchedWindow, &QWindow::heightChanged, this, [this]() { tellCut(); updateBounds(); });
    connect(m_watchedWindow, &QWindow::windowStateChanged, this, [this]() { tellCut(); }, Qt::QueuedConnection);
    for (QScreen* screen : QGuiApplication::screens()) {
        connect(screen, &QScreen::availableGeometryChanged, this, [this]() { tellCut(); }, Qt::QueuedConnection);
    }
    connect(qApp, &QGuiApplication::screenAdded, this, [this](QScreen* screen) {
        connect(screen, &QScreen::availableGeometryChanged, this, [this]() { tellCut(); }, Qt::QueuedConnection);
        tellCut();
    });
    connect(qApp, &QGuiApplication::screenRemoved, this, [this]() { tellCut(); }, Qt::QueuedConnection);

    Impl& impl = *m_impl;
    impl.profile = new QQuickWebEngineProfile();
    const QString dataPath = globalConfiguration()->userAppDataPath().toQString() + "/webview";
    QDir().mkpath(dataPath + "/storage");
    QDir().mkpath(dataPath + "/cache");
    impl.profile->setPersistentStoragePath(dataPath + "/storage");
    impl.profile->setCachePath(dataPath + "/cache");
    impl.profile->setHttpCacheType(QQuickWebEngineProfile::DiskHttpCache);
    impl.profile->setPersistentCookiesPolicy(QQuickWebEngineProfile::NoPersistentCookies);

    impl.handler = new WebSchemeHandler([this](const QUrl& url, QByteArray& type, int& status) {
        return resource(url, type, status);
    }, this);
    impl.profile->installUrlSchemeHandler(ORIGIN_SCHEME, impl.handler);

    impl.guard = new WebRequestGuard(this);
    impl.profile->setUrlRequestInterceptor(impl.guard);

    impl.link = new WebLink(this);
    connect(impl.link, &WebLink::send, this, [this](const QString& json, int files) {
        QStringList paths;
        if (files > 0 && m_impl) {
            paths = m_impl->dropPaths.mid(0, files);
            m_impl->dropPaths.clear();
        }
        QPointer<WebView> self(this);
        QMetaObject::invokeMethod(this, [self, json, paths]() {
            if (self && self->m_bridge) {
                self->m_bridge->receive(json, paths);
            }
        }, Qt::QueuedConnection);
    });

    impl.channel = new QQmlWebChannel(this);
    impl.channel->registerObject(QStringLiteral("bridge"), impl.link);

    QQmlComponent viewComponent(qmlEngine(this));
    viewComponent.setData("import QtQuick\nimport QtWebEngine\nWebEngineView {}\n", QUrl(QStringLiteral("qrc:/web/WebEngineHost.qml")));
    if (viewComponent.isError()) {
        LOGE() << "web view component failed: " << viewComponent.errorString();
    }
    QObject* viewObject = viewComponent.create(qmlContext(this));
    impl.view = qobject_cast<QQuickWebEngineView*>(viewObject);
    if (!impl.view) {
        LOGE() << "web view could not be made";
        setError(QStringLiteral("Qt WebEngine is not available"));
        return;
    }
    impl.view->setParentItem(this);
    impl.view->setProfile(impl.profile);
    impl.view->setWebChannel(impl.channel);
    impl.view->setBackgroundColor(Qt::transparent);
    impl.view->setActiveFocusOnPress(true);
    impl.view->setZoomFactor(m_zoom);

    QQuickWebEngineSettings* settings = impl.view->settings();
    settings->setJavascriptCanOpenWindows(false);
    settings->setJavascriptCanAccessClipboard(false);
    settings->setLocalContentCanAccessRemoteUrls(false);
    settings->setLocalContentCanAccessFileUrls(false);
    settings->setHyperlinkAuditingEnabled(false);
    settings->setDnsPrefetchEnabled(false);
    settings->setPluginsEnabled(false);
    settings->setPdfViewerEnabled(false);
    settings->setNavigateOnDropEnabled(false);
    settings->setAllowWindowActivationFromJavaScript(false);
    settings->setPlaybackRequiresUserGesture(false);
    settings->setShowScrollBars(false);
    settings->setErrorPageEnabled(false);
    settings->setFullScreenSupportEnabled(false);
    settings->setWebGLEnabled(true);

    connect(impl.view, &QQuickWebEngineView::loadingChanged, this, [this](const QWebEngineLoadingInfo& info) {
        if (info.status() == QWebEngineLoadingInfo::LoadSucceededStatus) {
            QTimer::singleShot(3000, this, &WebView::reveal);
        } else if (info.status() == QWebEngineLoadingInfo::LoadFailedStatus) {
            LOGE() << "web page failed: " << info.errorString() << " code " << info.errorCode() << " url " << info.url().toString();
            setError(info.errorString());
        }
    });
    connect(impl.view, &QQuickWebEngineView::javaScriptConsoleMessage, this,
            [](QQuickWebEngineView::JavaScriptConsoleMessageLevel level, const QString& message, int line, const QString& source) {
        if (level != QQuickWebEngineView::InfoMessageLevel) {
            LOGW() << "page console: " << source << ":" << line << " " << message;
        }
    });
    connect(impl.view, &QQuickWebEngineView::navigationRequested, this, [](QWebEngineNavigationRequest* request) {
        const QUrl url = request->url();
        if (url.scheme().toLatin1() == ORIGIN_SCHEME && url.host() == ORIGIN_HOST) {
            request->accept();
        } else {
            request->reject();
        }
    });
    connect(impl.view, &QQuickWebEngineView::permissionRequested, this, [](QWebEnginePermission permission) {
        permission.deny();
    });
    connect(impl.view, &QQuickWebEngineView::contextMenuRequested, this, [](QWebEngineContextMenuRequest* request) {
        request->setAccepted(false);
    });
    connect(impl.view, &QQuickWebEngineView::renderProcessTerminated, this, [this]() {
        LOGE() << "web process terminated";
        if (m_impl && m_impl->view) {
            m_impl->view->reload();
        }
    });

    updateBounds();
    impl.view->setUrl(QUrl(QStringLiteral("mina://") + ORIGIN_HOST + "/index.html"));
}
