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

#define NOMINMAX
#include <windows.h>

using namespace au::appshell;

static const muse::Settings::Key AUTO_KEY("appshell", "application/looksForUpdates");
static const muse::Settings::Key LAST_KEY("appshell", "application/lookedForUpdates");
static const muse::Settings::Key KNOWN_KEY("appshell", "application/knownUpdate");

static const QString RELEASES("https://github.com/minavian/Minaudacity/releases/");
static const QString API("https://api.github.com/repos/minavian/Minaudacity/releases/tags/");
static const QString SETUP("Minaudacity-Setup.exe");
static constexpr int A_DAY = 20 * 60 * 60;          // a bit less, or it slips an hour every day
static constexpr int SILENCE = 20000;               // no answer for that long is none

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
    connect(&m_leaving, &QTimer::timeout, this, &AppUpdate::leave);
}

AppUpdate::~AppUpdate()
{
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

    // what the last update left behind
    if (multiwindowsProvider()->windowCount() == 1) {
        QDir(folder()).removeRecursively();
    }

    const QString known = muse::settings()->value(KNOWN_KEY).toQString();
    if (newer(known, m_mine)) {
        m_version = known;
        setState("found");
    }

    const qint64 now = QDateTime::currentSecsSinceEpoch(), last = muse::settings()->value(LAST_KEY).toQString().toLongLong();
    // a clock that was wrong once doesn't stop it for good
    if (!automatic() || (last <= now && now - last < A_DAY)) {
        return;
    }

    // by itself it only ever says something when there is something new
    askLatest([this](const QString& version) {
        if (newer(version, m_mine) && (m_state.isEmpty() || m_state == "found")) {
            m_version = version;
            setState("found");
        }
    });
}

void AppUpdate::look()
{
    if (m_state == "looking" || m_state == "loading" || m_state == "leaving") {
        return;
    }

    setState("looking");
    askLatest([this](const QString& version) {
        if (version.isEmpty()) {
            return setState("offline");
        }
        m_version = version;
        setState(newer(version, m_mine) ? "found" : "newest");
    });
}

void AppUpdate::load()
{
    if (m_state == "looking" || m_state == "loading" || m_state == "leaving") {
        return;
    }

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

void AppUpdate::install()
{
    if ((m_state != "ready" && m_state != "others") || recordController()->isRecording()) {
        return;
    }

    // they hold on to the files too, and may have something unsaved
    if (multiwindowsProvider()->windowCount() > 1) {
        return setState("others");
    }

    // it may ask to save, that can't happen inside of the page's call
    QMetaObject::invokeMethod(this, [this]() {
        if (!projectFilesController()->closeOpenedProject()) {
            return setState("ready");
        }

        setState("leaving");
        // its window comes to the front, not behind the others
        AllowSetForegroundWindow(ASFW_ANY);
        apart([hash = m_hash]() {
            return whole(hash) && QProcess::startDetached(folder() + "/" + SETUP, { "/now" });
        }, [this](bool ok) {
            if (!ok) {
                return setState("broken");
            }
            m_waited = 0;
            m_leaving.start();
        });
    }, Qt::QueuedConnection);
}

// stays till the window of the setup is there, so there's never nothing to see
void AppUpdate::leave()
{
    const HWND setup = FindWindowW(L"MinaudacitySetup", nullptr);
    m_waited += m_leaving.interval();
    if (!(setup && IsWindowVisible(setup)) && m_waited < 6000) {
        return;
    }

    m_leaving.stop();
    // it's allowed to do that as long as it has the front itself, else the setup only blinks in the taskbar
    if (setup) {
        SetForegroundWindow(setup);
    }
    if (QWindow* window = mainWindow()->qWindow()) {
        window->close();
    }
}
