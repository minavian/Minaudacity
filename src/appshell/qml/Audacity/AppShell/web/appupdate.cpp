// Owner: Mina Vian. GPL-3.0, like the rest
#include "appupdate.h"

#include <QCoreApplication>
#include <QCryptographicHash>
#include <QDateTime>
#include <QDir>
#include <QFile>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QNetworkAccessManager>
#include <QNetworkReply>
#include <QProcess>
#include <QRegularExpression>
#include <QStandardPaths>
#include <QThreadPool>
#include <QUrl>
#include <QVersionNumber>
#include <QWindow>

#include "framework/global/log.h"
#include "framework/global/settings.h"

#ifdef Q_OS_WIN
#define NOMINMAX
#include "handover.h"
#endif

using namespace au::appshell;

static const muse::Settings::Key AUTO_KEY("appshell", "application/looksForUpdates");
static const muse::Settings::Key LAST_KEY("appshell", "application/lookedForUpdates");
static const muse::Settings::Key KNOWN_KEY("appshell", "application/knownUpdate");

static const QString RELEASES("https://github.com/minavian/Minaudacity/releases/");
static const QString API("https://api.github.com/repos/minavian/Minaudacity/releases/tags/");
static const QString SETUP("Minaudacity-Setup.exe");
static constexpr int A_DAY = 20 * 60 * 60;          // a bit less, or it slips an hour every day
static constexpr int SILENCE = 20000;               // no answer for that long is none
static constexpr int PATIENCE = 25000;              // windows looks through the setup before it lets it start

static QString folder()
{
    return QStandardPaths::writableLocation(QStandardPaths::TempLocation) + "/Minaudacity-update";
}

// what lies there now, not what came in
static bool whole(const QByteArray& want)
{
    QFile file(folder() + "/" + SETUP);
    QCryptographicHash hash(QCryptographicHash::Sha256);
    return !want.isEmpty() && file.open(QIODevice::ReadOnly) && hash.addData(&file) && hash.result() == want;
}

// it's a beta since 0.10, 1.0 is the stable one. 1 to 6 and 1.0.7 to 1.0.14 had their numbers before that, they are older than any beta.
// so after 1.0 comes 1.1, these are taken
static QVersionNumber place(const QString& name)
{
    const QVersionNumber number = QVersionNumber::fromString(name);
    const bool first = number.segmentCount() == 1 && number.majorVersion() <= 6;
    const bool second = number.segmentCount() == 3 && number.majorVersion() == 1 && number.minorVersion() == 0
                        && number.microVersion() >= 7 && number.microVersion() <= 14;
    return first ? QVersionNumber(0, 0, number.majorVersion()) : second ? QVersionNumber(0, 0, number.microVersion()) : number;
}

static bool newer(const QString& a, const QString& b)
{
    return place(a) > place(b);
}

AppUpdate::AppUpdate(QObject* parent)
    : QObject(parent), muse::Contextable(muse::iocCtxForQmlObject(this))
{
    muse::settings()->setDefaultValue(AUTO_KEY, muse::Val(true));
    muse::settings()->setDefaultValue(LAST_KEY, muse::Val(std::string()));
    muse::settings()->setDefaultValue(KNOWN_KEY, muse::Val(std::string()));

    m_leaving.setInterval(50);
#ifdef Q_OS_WIN
    connect(&m_leaving, &QTimer::timeout, this, &AppUpdate::watch);
    qApp->installNativeEventFilter(this);
#endif
}

AppUpdate::~AppUpdate()
{
#ifdef Q_OS_WIN
    qApp->removeNativeEventFilter(this);
#endif
    if (m_loading) {
        m_loading->disconnect(this);
        m_loading->abort();
    }
}

QString AppUpdate::state() const { return m_state; }
QString AppUpdate::version() const { return m_version; }
double AppUpdate::progress() const { return m_progress; }

void AppUpdate::setState(const QString& state)
{
    m_state = state;
    emit changed();
}

bool AppUpdate::automatic() const
{
    return muse::settings()->value(AUTO_KEY).toBool();
}

void AppUpdate::setAutomatic(bool automatic)
{
    muse::settings()->setSharedValue(AUTO_KEY, muse::Val(automatic));
    emit changed();
}

void AppUpdate::start(const QString& mine)
{
    if (!m_mine.isEmpty()) {
        return;
    }
    m_mine = mine;

#ifdef Q_OS_WIN
    // what the last update left behind
    if (multiwindowsProvider()->windowCount() == 1) {
        QDir(folder()).removeRecursively();
    }

    const QString known = muse::settings()->value(KNOWN_KEY).toQString();
    if (newer(known, m_mine)) {
        m_version = known;
        setState("found");
    }
#endif

    const qint64 now = QDateTime::currentSecsSinceEpoch(), last = muse::settings()->value(LAST_KEY).toQString().toLongLong();
    // a clock that was wrong once doesn't stop it for good
    if (!automatic() || (last <= now && now - last < A_DAY)) {
        return;
    }

    // by itself it only ever says something when there is something new
    askLatest([this](const QString& version) {
#ifdef Q_OS_WIN
        if (newer(version, m_mine) && (m_state.isEmpty() || m_state == "found")) {
            m_version = version;
            setState("found");
        }
#else
        Q_UNUSED(version)
#endif
    });
}

void AppUpdate::look()
{
    if (m_state == "looking" || m_state == "loading" || m_state == "asking" || m_state == "leaving") {
        return;
    }

    setState("looking");
    askLatest([this](const QString& version) {
        if (version.isEmpty()) {
            return setState("offline");
        }
        m_version = version;
#ifdef Q_OS_WIN
        setState(newer(version, m_mine) ? "found" : "newest");
#else
        setState("newest");
#endif
    });
}

void AppUpdate::load()
{
    if (m_state == "looking" || m_state == "loading" || m_state == "asking" || m_state == "leaving") {
        return;
    }

#ifndef Q_OS_WIN
    setState("newest");
    return;
#endif

    m_progress = 0;
    emit progressChanged();
    setState("loading");
    // asks again, there may be an even newer one by now
    askLatest([this](const QString& version) {
        if (version.isEmpty()) {
            return setState("offline");
        }
        m_version = version;
        if (!newer(version, m_mine)) {
            return setState("newest");
        }
        askHash([this](const QByteArray& hash) {
            if (hash.isEmpty()) {
                return setState("broken");
            }
            emit changed();
            get(hash);
        });
    });
}

QNetworkReply* AppUpdate::request(const QUrl& url, bool follow)
{
    if (!m_net) {
        m_net = std::make_unique<QNetworkAccessManager>();
    }

    QNetworkRequest request(url);
    request.setHeader(QNetworkRequest::UserAgentHeader, "Minaudacity");
    request.setTransferTimeout(SILENCE);
    if (!follow) {
        request.setAttribute(QNetworkRequest::RedirectPolicyAttribute, QNetworkRequest::ManualRedirectPolicy);
    }

    QNetworkReply* reply = follow ? m_net->get(request) : m_net->head(request);
    connect(reply, &QNetworkReply::finished, reply, &QObject::deleteLater);
    return reply;
}

// the page of the latest release sends on to the one w/ its number. the api would tell too, but only 60 times an hour
// for everybody behind the same connection
void AppUpdate::askLatest(std::function<void(const QString&)> then)
{
    QNetworkReply* reply = request(QUrl(RELEASES + "latest"), false);
    connect(reply, &QNetworkReply::finished, this, [this, reply, then]() {
        const QString to = reply->attribute(QNetworkRequest::RedirectionTargetAttribute).toUrl().path();
        const QString tag = to.section("/releases/tag/", 1), version = tag.startsWith('v') ? tag.mid(1) : tag;
        if (QVersionNumber::fromString(version).isNull()) {
            LOGW() << "github didn't tell the version: " << reply->errorString();
            return then({});
        }

        m_tag = tag;
        muse::settings()->setSharedValue(LAST_KEY, muse::Val(std::to_string(QDateTime::currentSecsSinceEpoch())));
        muse::settings()->setSharedValue(KNOWN_KEY, muse::Val(version.toStdString()));
        then(version);
    });
}

// from the api, or from the list of files on the release page when that has enough of us
void AppUpdate::askHash(std::function<void(const QByteArray&)> then)
{
    QNetworkReply* reply = request(QUrl(API + m_tag));
    connect(reply, &QNetworkReply::finished, this, [this, reply, then]() {
        for (const QJsonValue& value : QJsonDocument::fromJson(reply->readAll()).object().value("assets").toArray()) {
            const QJsonObject file = value.toObject();
            const QString hash = file.value("digest").toString();
            if (file.value("name").toString() == SETUP && hash.startsWith("sha256:")) {
                return then(QByteArray::fromHex(hash.mid(7).toLatin1()));
            }
        }

        QNetworkReply* page = request(QUrl(RELEASES + "expanded_assets/" + m_tag));
        connect(page, &QNetworkReply::finished, this, [page, then]() {
            static const QRegularExpression HASH("/" + QRegularExpression::escape(SETUP) + "\".*?sha256:([0-9a-f]{64})",
                                                 QRegularExpression::DotMatchesEverythingOption);
            const QString hash = HASH.match(QString::fromUtf8(page->readAll())).captured(1);
            if (hash.isEmpty()) {
                LOGW() << "github didn't tell the hash: " << page->errorString();
            }
            then(QByteArray::fromHex(hash.toLatin1()));
        });
    });
}

void AppUpdate::get(const QByteArray& hash)
{
    m_hash = hash;

    QDir().mkpath(folder());
    auto file = std::make_shared<QFile>(folder() + "/" + SETUP);
    if (!file->open(QIODevice::WriteOnly | QIODevice::Truncate)) {
        return setState("broken");
    }

    QNetworkReply* reply = request(QUrl(RELEASES + "download/" + m_tag + "/" + SETUP));
    m_loading = reply;
    connect(reply, &QNetworkReply::readyRead, this, [this, reply, file]() {
        file->write(reply->readAll());
        const double size = reply->header(QNetworkRequest::ContentLengthHeader).toDouble();
        const double progress = size > 0 ? std::min(1.0, double(file->pos()) / size) : 0;
        // whole percents are enough for anybody
        if (int(progress * 100) != int(m_progress * 100)) {
            m_progress = progress;
            emit progressChanged();
        }
    });
    connect(reply, &QNetworkReply::finished, this, [this, reply, file]() {
        file->write(reply->readAll());
        const bool written = file->flush() && file->error() == QFileDevice::NoError;
        file->close();
        if (reply->error() != QNetworkReply::NoError || !written) {
            LOGW() << "the update didn't come through: " << reply->errorString();
            return setState("broken");
        }
        apart([hash = m_hash]() { return whole(hash); }, [this](bool ok) {
            if (!ok) {
                LOGW() << "the update isn't what github has";
            }
            setState(ok ? "ready" : "broken");
        });
    });
}

// windows looks through a new exe before it lets anybody have it, that takes a second or two and the page would stand still
void AppUpdate::apart(std::function<bool()> work, std::function<void(bool)> then)
{
    QPointer<AppUpdate> self(this);
    QThreadPool::globalInstance()->start([self, work, then]() {
        const bool ok = work();
        QMetaObject::invokeMethod(qApp, [self, ok, then]() {
            if (self) {
                then(ok);
            }
        }, Qt::QueuedConnection);
    });
}

QWindow* AppUpdate::window() const
{
    return mainWindow() ? mainWindow()->qWindow() : nullptr;
}

// ---- the update from inside of the app. the setup starts while the question is still open, it takes a moment and waits out of sight
void AppUpdate::install()
{
#ifdef Q_OS_WIN
    QWindow* window = this->window();
    if (m_state != "ready" || recordController()->isRecording() || !window) {
        return;
    }

    setState("asking");
    m_setup = nullptr;
    m_button = {};
    const QStringList how { "/now", "/from=" + QString::number(quintptr(window->winId())) };
    apart([hash = m_hash, how]() {
        return whole(hash) && QProcess::startDetached(folder() + "/" + SETUP, how);
    }, [this](bool ok) {
        if (!ok && (m_state == "asking" || m_state == "leaving")) {
            LOGW() << "the setup didn't start";
            stay("broken");
        }
    });

    // it may ask to save, that can't happen inside of the page's call
    QMetaObject::invokeMethod(this, [this]() {
        const bool settled = projectFilesController()->settleProject();
        if (m_state != "asking" || !settled) {
            return stay(m_state == "asking" ? "ready" : m_state);
        }
        // from here on the page only shows its record button and takes nothing anymore, the project is closed when nobody sees it
        setState("leaving");
        m_waited = 0;
        m_leaving.start();
    }, Qt::QueuedConnection);
#endif
}

void AppUpdate::covered(double x, double y, double radius)
{
#ifdef Q_OS_WIN
    if (m_state != "leaving" || m_button.there) {
        return;
    }
    m_button = { true, false, float(x), float(y), float(radius) };
    handOver();
#else
    Q_UNUSED(x)
    Q_UNUSED(y)
    Q_UNUSED(radius)
#endif
}

#ifdef Q_OS_WIN
bool AppUpdate::waits(HWND__* setup)
{
    if (m_state != "asking" && m_state != "leaving") {
        return false;
    }
    m_setup = setup;
    QMetaObject::invokeMethod(this, &AppUpdate::handOver, Qt::QueuedConnection);
    return true;
}

// both are ready, so the setup gets to know where the window and its button are and puts itself right over them
void AppUpdate::handOver()
{
    QWindow* window = this->window();
    if (m_state != "leaving" || !m_setup || !m_button.there || m_button.given || !window) {
        return;
    }
    m_button.given = true;
    m_waited = 0;

    const HWND own = HWND(window->winId());
    RECT at {};
    GetWindowRect(own, &at);
    handover::Place place { at.left, at.top, at.right, at.bottom, m_button.x, m_button.y, m_button.radius,
                            float(window->property("round").toDouble() * window->devicePixelRatio()) };
    COPYDATASTRUCT data { handover::PLACE, sizeof(place), &place };

    // it has the same shadow, two of them would be too dark
    QMetaObject::invokeMethod(window, "handOver", Q_ARG(QVariant, true));
    // it's allowed to do that as long as it has the front itself, else the setup only blinks in the taskbar
    DWORD process = 0;
    GetWindowThreadProcessId(m_setup, &process);
    AllowSetForegroundWindow(process);
    DWORD_PTR ok = 0;
    SendMessageTimeoutW(m_setup, WM_COPYDATA, WPARAM(own), LPARAM(&data), SMTO_ABORTIFHUNG, 2000, &ok);
}

// nothing is lost when the setup never comes, or goes in between
void AppUpdate::watch()
{
    m_waited += m_leaving.interval();
    const bool gone = m_setup && !IsWindow(m_setup);
    if (gone || m_waited > (m_button.given ? 4000 : PATIENCE)) {
        LOGW() << "the setup didn't come";
        stay("broken");
    }
}

// the setup lies over all of it, so nobody sees the window go
void AppUpdate::leave()
{
    QWindow* window = this->window();
    if (m_state != "leaving" || !window) {
        return;
    }
    m_leaving.stop();
    SetWindowPos(HWND(window->winId()), nullptr, 0, 0, 0, 0, SWP_HIDEWINDOW | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
    window->setProperty("left", true); // nothing to fade out
    window->close();
}

void AppUpdate::stay(const QString& state)
{
    m_leaving.stop();
    if (m_setup) {
        PostMessageW(m_setup, handover::message(), handover::NOT_NOW, 0);
        m_setup = nullptr;
    }
    if (m_button.given) {
        if (QWindow* window = this->window()) {
            QMetaObject::invokeMethod(window, "handOver", Q_ARG(QVariant, false));
        }
    }
    projectFilesController()->unsettleProject();
    setState(state);
}

// ---- the setup was started by hand and asks there what to keep, so nobody has to come here for it

long long AppUpdate::howItIs() const
{
    long long is = handover::KNOWS;
    const project::IAudacityProjectPtr project = globalContext()->currentProject();
    const QWindow* window = this->window();
    // a project in the cloud has questions of its own
    if (m_state == "asking" || m_state == "leaving" || (window && window->property("asking").toBool())
        || (project && project->isCloudProject())) {
        is |= handover::BUSY;
    }
    if (recordController()->isRecording()) {
        is |= handover::RECORDS | handover::UNSAVED;
    }
    if (project) {
        is |= project->hasUnsavedChanges() ? handover::UNSAVED : 0;
        is |= project->isNewlyCreated() ? handover::NAMELESS : 0;
    }
    return is;
}

void AppUpdate::wish(unsigned keep, const QString& path, HWND__* setup, int waited)
{
    // what is being recorded ends first
    if (recordController()->isRecording() && waited < 5000) {
        if (!waited) {
            dispatcher()->dispatch(muse::actions::ActionQuery("action://record/stop"));
        }
        QTimer::singleShot(50, this, [this, keep, path, setup, waited]() { wish(keep, path, setup, waited + 50); });
        return;
    }

    bool ok = true;
    const project::IAudacityProjectPtr project = globalContext()->currentProject();
    if (project && keep == handover::SAVE && project->hasUnsavedChanges()) {
        ok = path.isEmpty() ? !project->isNewlyCreated() && projectFilesController()->saveProject()
             : projectFilesController()->saveProjectLocally(muse::io::path_t(path));
        // it didn't work, or there is something new by now
        ok = ok && !project->hasUnsavedChanges();
    } else if (project && keep == handover::NOTHING_TO_KEEP) {
        ok = !project->hasUnsavedChanges();
    }

    QWindow* window = this->window();
    if (!ok || !window || !projectFilesController()->settleProject(false)) {
        PostMessageW(setup, handover::message(), handover::STAYS, 0);
        return;
    }
    QMetaObject::invokeMethod(window, "leave");
}

bool AppUpdate::nativeEventFilter(const QByteArray& type, void* message, qintptr* result)
{
    const MSG* msg = static_cast<const MSG*>(message);
    if (type != "windows_generic_MSG" || !msg || (msg->message != handover::message() && msg->message != WM_COPYDATA)) {
        return false;
    }
    const QWindow* window = this->window();
    if (!window || msg->hwnd != HWND(window->winId())) {
        return false;
    }

    if (msg->message == WM_COPYDATA) {
        const COPYDATASTRUCT* data = reinterpret_cast<const COPYDATASTRUCT*>(msg->lParam);
        if (!data || data->dwData != handover::WISH || data->cbData != sizeof(handover::Wish)) {
            return false;
        }
        const handover::Wish* wants = static_cast<const handover::Wish*>(data->lpData);
        const QString path = QString::fromWCharArray(wants->path, qsizetype(wcsnlen(wants->path, std::size(wants->path))));
        const HWND setup = HWND(msg->wParam);
        // the setup waits for the end of this call, so all of it comes after
        QMetaObject::invokeMethod(this, [this, keep = wants->keep, path, setup]() { wish(keep, path, setup); }, Qt::QueuedConnection);
        *result = TRUE;
        return true;
    }

    switch (msg->wParam) {
    case handover::ASKS:
        *result = howItIs();
        return true;
    case handover::WAITS:
        *result = waits(HWND(msg->lParam));
        return true;
    case handover::COVERS:
        QMetaObject::invokeMethod(this, &AppUpdate::leave, Qt::QueuedConnection);
        return true;
    default:
        return false;
    }
}

#endif
