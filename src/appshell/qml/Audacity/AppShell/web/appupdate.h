// looks for a new version on github once a day, gets it when somebody wants it and starts its setup
// nothing about anybody is sent, it only reads what the release page says. only runs a file w/ the hash github has for it
// Owner: Mina Vian. GPL-3.0, like the rest
#pragma once

#include <functional>
#include <memory>

#include <QByteArray>
#include <QObject>
#include <QPointer>
#include <QTimer>
#include <qqmlintegration.h>

#include "framework/global/modularity/ioc.h"
#include "framework/multiwindows/imultiwindowsprovider.h"
#include "framework/ui/imainwindow.h"

#include "project/iprojectfilescontroller.h"
#include "record/irecordcontroller.h"

class QNetworkAccessManager;
class QNetworkReply;
class QUrl;

namespace au::appshell {
class AppUpdate : public QObject, public muse::Contextable
{
    Q_OBJECT
    QML_ELEMENT

    //! NOTE empty, looking, newest, found, loading, ready, leaving, offline, broken, others
    Q_PROPERTY(QString state READ state NOTIFY changed)
    Q_PROPERTY(QString version READ version NOTIFY changed)
    Q_PROPERTY(double progress READ progress NOTIFY progressChanged)
    Q_PROPERTY(bool automatic READ automatic WRITE setAutomatic NOTIFY changed)

    muse::GlobalInject<muse::mi::IMultiWindowsProvider> multiwindowsProvider;
    muse::ContextInject<muse::ui::IMainWindow> mainWindow { this };
    muse::ContextInject<project::IProjectFilesController> projectFilesController { this };
    muse::ContextInject<record::IRecordController> recordController { this };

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

signals:
    void changed();
    void progressChanged();

private:
    void setState(const QString& state);
    QNetworkReply* request(const QUrl& url, bool follow = true);
    void askLatest(std::function<void(const QString& version)> then);
    void askHash(std::function<void(const QByteArray& hash)> then);
    void get(const QByteArray& hash);
    void leave();
    void apart(std::function<bool()> work, std::function<void(bool)> then);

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
};
}
