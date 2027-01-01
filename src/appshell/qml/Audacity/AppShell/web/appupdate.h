// looks for a new version on github once a day, gets it when somebody wants it and starts its setup. that one takes the place of the
// window, see handover.h, or is started by hand and asks from there what should happen to the project
// nothing about anybody is sent, it only reads what the release page says. only runs a file w/ the hash github has for it
// Owner: Mina Vian. GPL-3.0, like the rest
#pragma once

#include <functional>
#include <memory>

#include <QAbstractNativeEventFilter>
#include <QByteArray>
#include <QObject>
#include <QPointer>
#include <QTimer>
#include <qqmlintegration.h>

#include "framework/actions/iactionsdispatcher.h"
#include "framework/global/modularity/ioc.h"
#include "framework/multiwindows/imultiwindowsprovider.h"
#include "framework/ui/imainwindow.h"

#include "context/iglobalcontext.h"
#include "project/iprojectfilescontroller.h"
#include "record/irecordcontroller.h"

struct HWND__;
class QNetworkAccessManager;
class QNetworkReply;
class QUrl;
class QWindow;

namespace au::appshell {
class AppUpdate : public QObject,
#ifdef Q_OS_WIN
    public QAbstractNativeEventFilter,
#endif
    public muse::Contextable
{
    Q_OBJECT
    QML_ELEMENT

    //! NOTE empty, looking, newest, found, loading, ready, asking, leaving, offline, broken
    Q_PROPERTY(QString state READ state NOTIFY changed)
    Q_PROPERTY(QString version READ version NOTIFY changed)
    Q_PROPERTY(double progress READ progress NOTIFY progressChanged)
    Q_PROPERTY(bool automatic READ automatic WRITE setAutomatic NOTIFY changed)

    muse::GlobalInject<muse::mi::IMultiWindowsProvider> multiwindowsProvider;
    muse::ContextInject<muse::ui::IMainWindow> mainWindow { this };
    muse::ContextInject<project::IProjectFilesController> projectFilesController { this };
    muse::ContextInject<record::IRecordController> recordController { this };
    muse::ContextInject<context::IGlobalContext> globalContext { this };
    muse::ContextInject<muse::actions::IActionsDispatcher> dispatcher { this };

public:
    explicit AppUpdate(QObject* parent = nullptr);
    ~AppUpdate() override;

    QString state() const;
    QString version() const;
    double progress() const;
    bool automatic() const;
    void setAutomatic(bool automatic);

    //! NOTE mine is the version that runs, the page knows it
    Q_INVOKABLE void start(const QString& mine);
    Q_INVOKABLE void look();
    Q_INVOKABLE void load();
    Q_INVOKABLE void install();
    //! NOTE only the record button is left of the page, in pixels from the corner of the window
    Q_INVOKABLE void covered(double x, double y, double radius);

signals:
    void changed();
    void progressChanged();

private:
    void setState(const QString& state);
    QNetworkReply* request(const QUrl& url, bool follow = true);
    void askLatest(std::function<void(const QString& version)> then);
    void askHash(std::function<void(const QByteArray& hash)> then);
    void get(const QByteArray& hash);
    void apart(std::function<bool()> work, std::function<void(bool)> then);

#ifdef Q_OS_WIN
    bool nativeEventFilter(const QByteArray& type, void* message, qintptr* result) override;
    long long howItIs() const;
    bool waits(HWND__* setup);
    void handOver();
    void watch();
    void leave();
    void stay(const QString& state);
    void wish(unsigned keep, const QString& path, HWND__* setup, int waited = 0);
#endif
    QWindow* window() const;

    QString m_mine;
    QString m_state;
    QString m_version;
    QString m_tag;
    QByteArray m_hash;
    double m_progress = 0;
    std::unique_ptr<QNetworkAccessManager> m_net;
    QPointer<QNetworkReply> m_loading;
    QTimer m_leaving;
    int m_waited = 0;
#ifdef Q_OS_WIN
    HWND__* m_setup = nullptr;
#endif
    struct {
        bool there = false, given = false;
        float x = 0, y = 0, radius = 0;
    } m_button;
};
}
