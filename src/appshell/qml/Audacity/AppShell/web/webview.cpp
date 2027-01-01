/*
 * Audacity: A Digital Audio Editor
 */
// webview2 has to go before qt, qt's macros break its header
#include <Windows.h>
#include <shlwapi.h>
#include <wrl.h>

#include "WebView2.h"
#include "WebView2EnvironmentOptions.h"

#include "webview.h"

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdlib>
#include <thread>
#include <utility>

#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QGuiApplication>
#include <QQuickWindow>
#include <QScreen>
#include <QStandardPaths>
#include <QTimer>
#include <QUrlQuery>
#include <QVersionNumber>

#include "startwindow.h"
#include "webbridge.h"

#include "log.h"

using namespace au::appshell;
using namespace Microsoft::WRL;

static const QString ORIGIN("https://ui.minaudacity.localhost");

// ---- the browser is up before the window wants it, a hidden page nobody sees starts it
static std::atomic<DWORD> s_warm = 0;

// has to be the same for both
static ComPtr<CoreWebView2EnvironmentOptions> browserOptions()
{
    //! NOTE no crash dumps to the vendor, no extensions
    auto options = Make<CoreWebView2EnvironmentOptions>();
    ComPtr<ICoreWebView2EnvironmentOptions3> options3;
    if (SUCCEEDED(options.As(&options3))) {
        options3->put_IsCustomCrashReportingEnabled(TRUE);
    }

    //! NOTE text with coloured edges turns grey while it moves and back when it stops, that looks like a nudge.
    //! scrolling glides also when windows has its animations off, only our own switch counts
    options->put_AdditionalBrowserArguments(L"--disable-lcd-text --enable-smooth-scrolling");
    return options;
}

static QString webviewFolder();
static LPCWSTR wide(const QString& string);

void au::appshell::warmUpWebView()
{
    const QString data = QDir::toNativeSeparators(QStandardPaths::writableLocation(QStandardPaths::AppLocalDataLocation) + "/webview");
    std::thread([data]() {
        CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
        MSG message;
        PeekMessageW(&message, nullptr, 0, 0, PM_NOREMOVE); // nothing can be sent to it before that
        s_warm = GetCurrentThreadId();

        const QString folder = webviewFolder();
        const HWND nowhere
            = CreateWindowExW(0, L"Static", L"", WS_POPUP, 0, 0, 0, 0, HWND_MESSAGE, nullptr, GetModuleHandleW(nullptr), nullptr);
        ComPtr<ICoreWebView2Controller> hidden;
        CreateCoreWebView2EnvironmentWithOptions(
            folder.isEmpty() ? nullptr : wide(folder), wide(data), browserOptions().Get(),
            Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
                [&hidden, nowhere](HRESULT, ICoreWebView2Environment* environment) -> HRESULT {
            if (environment) {
                environment->CreateCoreWebView2Controller(nowhere, Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
                                                              [&hidden](HRESULT, ICoreWebView2Controller* controller) -> HRESULT {
                    hidden = controller;
                    return S_OK;
                }).Get());
            }
            return S_OK;
        }).Get());

        // till the real page is there, or never comes
        const UINT_PTR end = SetTimer(nullptr, 0, 30000, nullptr);
        while (GetMessageW(&message, nullptr, 0, 0) > 0 && !(message.message == WM_TIMER && !message.hwnd && message.wParam == end)) {
            DispatchMessageW(&message);
        }
        if (hidden) {
            hidden->Close();
            hidden.Reset();
        }
        DestroyWindow(nowhere);
        CoUninitialize();
    }).detach();
}

static void closeStart()
{
    if (s_warm) {
        PostThreadMessageW(s_warm.exchange(0), WM_QUIT, 0, 0);
    }
    // the page needs a moment to get to its place
    if (startWindow.close) {
        QTimer::singleShot(150, qApp, std::exchange(startWindow.close, nullptr));
    }
}

struct WebView::Impl {
    ComPtr<ICoreWebView2Environment> environment;
    ComPtr<ICoreWebView2Controller> controller;
    ComPtr<ICoreWebView2> page;
    RECT normalPlace {};
};

static QString takeString(LPWSTR string)
{
    const QString result = QString::fromWCharArray(string);
    CoTaskMemFree(string);
    return result;
}

static LPCWSTR wide(const QString& string)
{
    return reinterpret_cast<LPCWSTR>(string.utf16());
}

// windows sometimes points to a version that isn't there anymore, while a whole one lies next to it. empty when windows finds it by itself
static QString webviewFolder()
{
    LPWSTR version = nullptr;
    const bool found = SUCCEEDED(GetAvailableCoreWebView2BrowserVersionString(nullptr, &version)) && version;
    CoTaskMemFree(version);
    if (found) {
        return QString();
    }

    QString best;
    QVersionNumber newest;
    for (const char* root : { "ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA" }) {
        const QDir dir(qEnvironmentVariable(root) + "/Microsoft/EdgeWebView/Application");
        for (const QString& name : dir.entryList(QDir::Dirs | QDir::NoDotAndDotDot)) {
            const QVersionNumber number = QVersionNumber::fromString(name);
            const QString folder = dir.filePath(name);
            if (number > newest && QFile::exists(folder + "/msedgewebview2.exe")
                && QFile::exists(folder + "/EBWebView/x64/EmbeddedBrowserWebView.dll")) {
                newest = number;
                best = folder;
            }
        }
    }
    LOGW() << "webview2 isn't where windows says, using " << best;
    return QDir::toNativeSeparators(best);
}

WebView::WebView(QQuickItem* parent)
    : QQuickItem(parent), m_impl(std::make_unique<Impl>())
{
}

WebView::~WebView()
{
    if (m_impl->controller) {
        m_impl->controller->Close();
    }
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
            if (m_impl->page) {
                m_impl->page->PostWebMessageAsJson(wide(json));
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
    closeStart();
    emit errorChanged();
}

void WebView::focusPage()
{
    if (m_impl->controller) {
        m_impl->controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
    }
}

void WebView::keepNormalPlace()
{
    //! NOTE qt mixes up screen and work area coordinates when a window is maximized,
    //! w/ a taskbar at the top it came back lower every time
    const HWND hwnd = reinterpret_cast<HWND>(m_watchedWindow->winId());

    auto remember = [this, hwnd]() {
        WINDOWPLACEMENT place { sizeof(WINDOWPLACEMENT) };
        if (!IsZoomed(hwnd) && !IsIconic(hwnd) && GetWindowPlacement(hwnd, &place)) {
            m_impl->normalPlace = place.rcNormalPosition;
        }
    };
    remember();

    connect(m_watchedWindow, &QWindow::xChanged, this, remember);
    connect(m_watchedWindow, &QWindow::yChanged, this, remember);
    connect(m_watchedWindow, &QWindow::widthChanged, this, remember);
    connect(m_watchedWindow, &QWindow::heightChanged, this, remember);

    const auto tell = [this]() { tellCut(); };
    connect(m_watchedWindow, &QWindow::xChanged, this, tell);
    connect(m_watchedWindow, &QWindow::yChanged, this, tell);
    connect(m_watchedWindow, &QWindow::widthChanged, this, tell);
    connect(m_watchedWindow, &QWindow::heightChanged, this, tell);
    connect(m_watchedWindow, &QWindow::windowStateChanged, this, tell, Qt::QueuedConnection);
    // a screen came, went or changed, or the taskbar did
    const auto watch = [this, tell](QScreen* screen) {
        connect(screen, &QScreen::availableGeometryChanged, this, tell, Qt::QueuedConnection);
    };
    for (QScreen* screen : QGuiApplication::screens()) {
        watch(screen);
    }
    connect(qApp, &QGuiApplication::screenAdded, this, [watch, tell](QScreen* screen) { watch(screen); tell(); });
    connect(qApp, &QGuiApplication::screenRemoved, this, tell, Qt::QueuedConnection);

    connect(m_watchedWindow, &QWindow::windowStateChanged, this, [this, hwnd]() {
        WINDOWPLACEMENT place { sizeof(WINDOWPLACEMENT) };
        if (!IsZoomed(hwnd) || IsRectEmpty(&m_impl->normalPlace) || !GetWindowPlacement(hwnd, &place)) {
            return;
        }
        if (!EqualRect(&place.rcNormalPosition, &m_impl->normalPlace)) {
            place.rcNormalPosition = m_impl->normalPlace;
            SetWindowPlacement(hwnd, &place);
        }
    }, Qt::QueuedConnection);
}

// how much of the window is past the edge of the screen, left top right bottom in pixels, another screen there doesn't count as cut
void WebView::tellCut(bool again)
{
    if (!m_impl->page || !m_watchedWindow) {
        return;
    }
    const HWND hwnd = reinterpret_cast<HWND>(m_watchedWindow->winId());
    MONITORINFO screen { sizeof(MONITORINFO) };
    RECT at {};
    // minimized it is far outside, nobody sees it then
    if (IsIconic(hwnd) || !GetWindowRect(hwnd, &at) || !GetMonitorInfoW(MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST), &screen)) {
        return;
    }
    if (IsZoomed(hwnd)) {
        at = screen.rcWork;
    }
    const RECT work = screen.rcWork, full = screen.rcMonitor;
    const long x = std::clamp((at.left + at.right) / 2, full.left, full.right - 1), y = std::clamp((at.top + at.bottom) / 2, full.top,
                                                                                                   full.bottom - 1);
    const auto cut = [](long past, long nextX, long nextY) {
        return past > 0 && !MonitorFromPoint({ nextX, nextY }, MONITOR_DEFAULTTONULL) ? past : 0L;
    };
    const QString now = QString("%1 %2 %3 %4")
                        .arg(cut(work.left - at.left, full.left - 1, y)).arg(cut(work.top - at.top, x, full.top - 1))
                        .arg(cut(at.right - work.right, full.right, y)).arg(cut(at.bottom - work.bottom, x, full.bottom));
    if (again || m_cut != now) {
        m_cut = now;
        m_impl->page->PostWebMessageAsJson(wide(QString("[{\"t\":\"event\",\"name\":\"cut\",\"data\":\"%1\"}]").arg(now)));
    }
}

void WebView::toggleMaximized()
{
    if (window()) {
        const HWND hwnd = reinterpret_cast<HWND>(window()->winId());
        PostMessage(hwnd, WM_SYSCOMMAND, IsZoomed(hwnd) ? SC_RESTORE : SC_MAXIMIZE, 0);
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
    if (m_shown || !m_impl->controller) {
        return;
    }
    if (startWindow.loaded) {
        startWindow.loaded(1);
    }
    // the exe plays its part to the end first
    if (const int rest = startWindow.rest ? std::exchange(startWindow.rest, nullptr)() : 0) {
        QTimer::singleShot(rest, this, &WebView::reveal);
        return;
    }
    m_shown = true;
    updateBounds();
    focusPage();
    tellCut();
    emit shownChanged();
    closeStart();
}

// the letters as they stand in the window right now, a byte for each pixel. at is what the page says about their places, see firstlook.h
static QByteArray letters(HWND window, const QByteArray& colors, const QList<QByteArray>& at)
{
    const int width = at.value(0).toInt(), height = at.value(1).toInt(), top = at.value(2).toInt();
    RECT place {};
    if (!window || !GetWindowRect(window, &place)) {
        return {};
    }
    const int wide = place.right - place.left, high = place.bottom - place.top;
    if (width <= 0 || height <= 0 || std::abs(wide - width) > 4 || top < 0 || top + height > high) {
        return {};
    }

    BITMAPINFO info { { sizeof(BITMAPINFOHEADER), wide, -high, 1, 32, BI_RGB } };
    void* bits = nullptr;
    const HDC dc = CreateCompatibleDC(nullptr);
    const HBITMAP bitmap = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &bits, nullptr, 0);
    const HGDIOBJ old = SelectObject(dc, bitmap);
    QByteArray result;
    if (bits && PrintWindow(window, dc, PW_RENDERFULLCONTENT)) {
        GdiFlush();
        // the channel w/ the most between the two colours
        const quint32 ground = colors.mid(1, 6).toUInt(nullptr, 16), ink = colors.mid(9, 6).toUInt(nullptr, 16);
        const auto part = [](quint32 color, int shift) { return int(color >> shift & 255); };
        const auto apart = [&](int shift) { return std::abs(part(ink, shift) - part(ground, shift)); };
        const int shift = std::max({ 0, 8, 16 }, [&](int a, int b) { return apart(a) < apart(b); });
        const int from = part(ground, shift), way = part(ink, shift) - from;
        const int second = int(std::lround(at.value(14).toDouble() - at.value(4).toDouble() * 0.8)); // here the second line starts
        result.fill(0, qsizetype(width) * height);
        for (int y = 0; way && y < height; ++y) {
            const int end = std::min({ int(at.value(y < second ? 13 : 15).toDouble()) + 3, width, wide });
            const quint32* row = static_cast<const quint32*>(bits) + size_t(y + top) * wide;
            for (int x = 0; x < end; ++x) {
                result[qsizetype(y) * width + x] = char(std::clamp((part(row[x], shift) - from) * 255 / way, 0, 255));
            }
        }
    }
    SelectObject(dc, old);
    DeleteObject(bitmap);
    DeleteDC(dc);
    return result;
}

// words is null when they don't stand there right now, in advanced mode too, then the ones from before stay. they were
// thrown away there once, and after that the start animation was missing
void WebView::keepFirst(const QString& colors, const QVariant& words) const
{
    const QString path = QStandardPaths::writableLocation(QStandardPaths::AppLocalDataLocation) + "/" START_FILE;
    const auto save = [path](const QByteArray& all) {
        QFile file(path);
        if (file.open(QIODevice::WriteOnly)) {
            file.write(all);
        }
    };
    QFile file(path);
    const QByteArray before = file.open(QIODevice::ReadOnly) ? file.readAll() : QByteArray();
    file.close();

    const QByteArray look = colors.toLatin1(), at = words.toString().toLatin1(), head = look + " " + at + "\n";
    if (words.isNull()) {
        if (!before.startsWith(look)) {
            save(look + (before.size() > look.size() ? before.mid(look.size()) : QByteArray(" \n")));
        }
        return;
    }
    if (before.startsWith(head)) {
        return;
    }
    // looked at twice, when they aren't the same something was moving
    const auto now = [this, look, at] {
        return m_watchedWindow ? letters(reinterpret_cast<HWND>(m_watchedWindow->winId()), look, at.split(' ')) : QByteArray();
    };
    QTimer::singleShot(100, this, [now, save, head, first = now()] {
        if (!first.isEmpty() && now() == first) {
            save(head + first);
        }
    });
}

void WebView::updateBounds()
{
    if (!m_impl->controller || !window()) {
        return;
    }

    const qreal ratio = window()->effectiveDevicePixelRatio();
    const QRectF rect = mapRectToScene(QRectF(0, 0, width(), height()));

    // from the real edges of the window
    const QSizeF frame = m_frame.isEmpty() ? QSizeF(window()->size()) : m_frame;
    const long left = std::lround(rect.left() * ratio), top = std::lround(rect.top() * ratio);
    const long right = std::lround((window()->width() - rect.right()) * ratio), bottom = std::lround(
        (window()->height() - rect.bottom()) * ratio);
    const RECT bounds { left, top, std::lround(frame.width() * ratio) - right, std::lround(frame.height() * ratio) - bottom };
    // its first picture is painted next to the window, else the desktop shows through for a moment
    const long aside = m_shown ? 0 : bounds.right;
    m_impl->controller->put_ZoomFactor(m_zoom);
    m_impl->controller->put_Bounds({ bounds.left + aside, bounds.top, bounds.right + aside, bounds.bottom });

    const QString pixels = QString("%1 %2").arg(bounds.right - bounds.left).arg(bounds.bottom - bounds.top);
    if (m_pixels != pixels || m_ratio != ratio) {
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
    connect(m_watchedWindow, &QWindow::activeChanged, this, [this]() {
        if (m_watchedWindow && m_watchedWindow->isActive()) {
            focusPage();
        }
    });

    const HWND hwnd = reinterpret_cast<HWND>(window()->winId());
    keepNormalPlace();

    const QString dataPath = globalConfiguration()->userAppDataPath().toQString() + "/webview";

    QPointer<WebView> self(this);

    const QString folder = webviewFolder();
    const HRESULT started = CreateCoreWebView2EnvironmentWithOptions(
        folder.isEmpty() ? nullptr : wide(folder), wide(QDir::toNativeSeparators(dataPath)), browserOptions().Get(),
        Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
            [self, hwnd](HRESULT result, ICoreWebView2Environment* environment) -> HRESULT {
        if (!self) {
            return S_OK;
        }
        if (FAILED(result) || !environment) {
            self->setError(QString("WebView2 could not start (0x%1)").arg(quint32(result), 8, 16, QChar('0')));
            return S_OK;
        }

        self->m_impl->environment = environment;

        environment->CreateCoreWebView2Controller(hwnd, Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(
                                                      [self](HRESULT result, ICoreWebView2Controller* controller) -> HRESULT {
            if (!self) {
                return S_OK;
            }
            if (FAILED(result) || !controller) {
                self->setError(QString("WebView2 could not open (0x%1)").arg(quint32(result), 8, 16, QChar('0')));
                return S_OK;
            }

            Impl& impl = *self->m_impl;
            impl.controller = controller;
            if (startWindow.loaded) {
                startWindow.loaded(0.72f);
            }
            controller->get_CoreWebView2(&impl.page);

            ComPtr<ICoreWebView2Settings> settings;
            impl.page->get_Settings(&settings);
            settings->put_IsStatusBarEnabled(FALSE);
            settings->put_IsZoomControlEnabled(FALSE);
            settings->put_AreDefaultContextMenusEnabled(FALSE);
            settings->put_AreHostObjectsAllowed(FALSE);
            settings->put_IsBuiltInErrorPageEnabled(FALSE);
#ifdef NDEBUG
            settings->put_AreDevToolsEnabled(FALSE);
#endif

            ComPtr<ICoreWebView2Settings3> settings3;
            if (SUCCEEDED(settings.As(&settings3))) {
                settings3->put_AreBrowserAcceleratorKeysEnabled(FALSE);
            }
            ComPtr<ICoreWebView2Settings4> settings4;
            if (SUCCEEDED(settings.As(&settings4))) {
                settings4->put_IsGeneralAutofillEnabled(FALSE);
                settings4->put_IsPasswordAutosaveEnabled(FALSE);
            }
            ComPtr<ICoreWebView2Settings5> settings5;
            if (SUCCEEDED(settings.As(&settings5))) {
                settings5->put_IsPinchZoomEnabled(FALSE);
            }
            ComPtr<ICoreWebView2Settings6> settings6;
            if (SUCCEEDED(settings.As(&settings6))) {
                settings6->put_IsSwipeNavigationEnabled(FALSE);
            }
            ComPtr<ICoreWebView2Settings8> settings8;
            if (SUCCEEDED(settings.As(&settings8))) {
                settings8->put_IsReputationCheckingRequired(FALSE); // only our own page, no url checks online
            }
            // the page has round corners, what is behind them is the window
            ComPtr<ICoreWebView2Controller2> controller2;
            if (SUCCEEDED(impl.controller.As(&controller2))) {
                controller2->put_DefaultBackgroundColor({ 0, 0, 0, 0 });
            }

            // only our page can be opened in here
            impl.page->add_NavigationStarting(Callback<ICoreWebView2NavigationStartingEventHandler>(
                                                  [](ICoreWebView2*, ICoreWebView2NavigationStartingEventArgs* args) -> HRESULT {
                LPWSTR uri = nullptr;
                args->get_Uri(&uri);
                if (!takeString(uri).startsWith(ORIGIN + "/")) {
                    args->put_Cancel(TRUE);
                }
                return S_OK;
            }).Get(), nullptr);

            impl.page->add_NewWindowRequested(Callback<ICoreWebView2NewWindowRequestedEventHandler>(
                                                  [](ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* args) -> HRESULT {
                args->put_Handled(TRUE);
                return S_OK;
            }).Get(), nullptr);

            impl.page->add_PermissionRequested(Callback<ICoreWebView2PermissionRequestedEventHandler>(
                                                   [](ICoreWebView2*, ICoreWebView2PermissionRequestedEventArgs* args) -> HRESULT {
                args->put_State(COREWEBVIEW2_PERMISSION_STATE_DENY);
                return S_OK;
            }).Get(), nullptr);

            impl.page->add_WebMessageReceived(Callback<ICoreWebView2WebMessageReceivedEventHandler>(
                                                  [self](ICoreWebView2*, ICoreWebView2WebMessageReceivedEventArgs* args) -> HRESULT {
                if (!self || !self->m_bridge) {
                    return S_OK;
                }

                LPWSTR json = nullptr;
                args->get_WebMessageAsJson(&json);
                const QString message = takeString(json);

                // dropped files come next to the message, the page itself never sees the paths
                QStringList paths;
                ComPtr<ICoreWebView2WebMessageReceivedEventArgs2> args2;
                ComPtr<ICoreWebView2ObjectCollectionView> objects;
                if (SUCCEEDED(args->QueryInterface(IID_PPV_ARGS(&args2))) && SUCCEEDED(args2->get_AdditionalObjects(&objects)) && objects) {
                    UINT32 count = 0;
                    objects->get_Count(&count);
                    for (UINT32 i = 0; i < count; ++i) {
                        ComPtr<IUnknown> object;
                        ComPtr<ICoreWebView2File> file;
                        if (SUCCEEDED(objects->GetValueAtIndex(i, &object)) && object && SUCCEEDED(object.As(&file))) {
                            LPWSTR path = nullptr;
                            file->get_Path(&path);
                            // the engine cuts names off at a /
                            paths << QDir::fromNativeSeparators(takeString(path));
                        }
                    }
                }

                //! NOTE a call can open a dialog w/ its own event loop, webview2 can't be re-entered from its own event
                QMetaObject::invokeMethod(self, [self, message, paths]() {
                    if (self && self->m_bridge) {
                        self->m_bridge->receive(message, paths);
                    }
                }, Qt::QueuedConnection);
                return S_OK;
            }).Get(), nullptr);

            impl.page->AddWebResourceRequestedFilter(wide(ORIGIN + "/*"), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL);
            impl.page->add_WebResourceRequested(Callback<ICoreWebView2WebResourceRequestedEventHandler>(
                                                    [self](ICoreWebView2*, ICoreWebView2WebResourceRequestedEventArgs* args) -> HRESULT {
                if (!self) {
                    return S_OK;
                }

                ComPtr<ICoreWebView2WebResourceRequest> request;
                args->get_Request(&request);
                LPWSTR uri = nullptr;
                request->get_Uri(&uri);

                QByteArray type;
                int status = 200;
                const QByteArray data = self->resource(QUrl(takeString(uri)), type, status);

                ComPtr<IStream> stream;
                stream.Attach(SHCreateMemStream(reinterpret_cast<const BYTE*>(data.constData()), UINT(data.size())));

                const QString headers = QString("Content-Type: %1\r\nCache-Control: no-store").arg(QString::fromLatin1(type));
                ComPtr<ICoreWebView2WebResourceResponse> response;
                self->m_impl->environment->CreateWebResourceResponse(stream.Get(), status, status == 200 ? L"OK" : L"Not Found",
                                                                     wide(headers), &response);
                args->put_Response(response.Get());
                return S_OK;
            }).Get(), nullptr);

            impl.page->add_ProcessFailed(Callback<ICoreWebView2ProcessFailedEventHandler>(
                                             [self](ICoreWebView2* page, ICoreWebView2ProcessFailedEventArgs* args) -> HRESULT {
                COREWEBVIEW2_PROCESS_FAILED_KIND kind;
                args->get_ProcessFailedKind(&kind);
                LOGE() << "webview process failed, kind: " << int(kind);
                if (kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED) {
                    page->Reload(); // the project lives in the app, so the page just comes back
                }
                return S_OK;
            }).Get(), nullptr);

            // it says itself when it knows its colours and when it has drawn w/ them, in light mode the first pictures were dark. this is for one that never does
            impl.page->add_NavigationCompleted(Callback<ICoreWebView2NavigationCompletedEventHandler>(
                                                   [self](ICoreWebView2*, ICoreWebView2NavigationCompletedEventArgs*) -> HRESULT {
                if (self) {
                    QTimer::singleShot(3000, self.data(), &WebView::reveal);
                }
                return S_OK;
            }).Get(), nullptr);
            self->updateBounds();
            impl.page->Navigate(wide(ORIGIN + "/index.html"));
            return S_OK;
        }).Get());
        return S_OK;
    }).Get());

    if (FAILED(started)) {
        setError(QString("WebView2 is not available (0x%1)").arg(quint32(started), 8, 16, QChar('0')));
    }
}

QByteArray WebView::resource(const QUrl& url, QByteArray& contentType, int& status) const
{
    const QString path = url.path();

    // /wave/<track>/<item>/<channel>/<level>/<tile>
    if (path.startsWith("/wave/")) {
        contentType = "application/octet-stream";
        const QStringList parts = path.split('/', Qt::SkipEmptyParts);
        QByteArray tile;
        if (m_waves && parts.size() == 6) {
            QMetaObject::invokeMethod(m_waves, "tile", Qt::DirectConnection, Q_RETURN_ARG(QByteArray, tile),
                                      Q_ARG(qlonglong, parts[1].toLongLong()), Q_ARG(qlonglong, parts[2].toLongLong()),
                                      Q_ARG(int, parts[3].toInt()), Q_ARG(int, parts[4].toInt()),
                                      Q_ARG(qlonglong, parts[5].toLongLong()));
        }
        return tile;
    }

    // /spectro/<track>/<item>/<channel>/<zoom level>/<tile>/<height>
    if (path.startsWith("/spectro/")) {
        contentType = "image/bmp";
        const QStringList parts = path.split('/', Qt::SkipEmptyParts);
        QByteArray image;
        if (m_waves && parts.size() == 7) {
            QMetaObject::invokeMethod(m_waves, "spectrogram", Qt::DirectConnection, Q_RETURN_ARG(QByteArray, image),
                                      Q_ARG(qlonglong, parts[1].toLongLong()), Q_ARG(qlonglong, parts[2].toLongLong()),
                                      Q_ARG(int, parts[3].toInt()), Q_ARG(int, parts[4].toInt()),
                                      Q_ARG(qlonglong, parts[5].toLongLong()), Q_ARG(int, parts[6].toInt()));
        }
        return image;
    }

    static const QHash<QString, QByteArray> TYPES {
        { "html", "text/html; charset=utf-8" }, { "css", "text/css; charset=utf-8" }, { "js", "text/javascript; charset=utf-8" },
        { "svg", "image/svg+xml" }, { "png", "image/png" }, { "ttf", "font/ttf" }, { "json", "application/json" },
        { "webm", "video/webm" }
    };
    contentType = TYPES.value(QFileInfo(path).suffix(), "application/octet-stream");

    if (!path.contains("..")) {
#ifdef MINAUDACITY_WEB_SOURCE_DIR
        // dev build reads the page from the source folder, reload shows the edits
        QFile source(QString(MINAUDACITY_WEB_SOURCE_DIR) + path);
        if (source.open(QIODevice::ReadOnly)) {
            return source.readAll();
        }
#endif
        QFile file(":/web" + path);
        if (file.open(QIODevice::ReadOnly)) {
            return file.readAll();
        }
    }

    status = 404;
    contentType = "text/plain";
    return QByteArray();
}
