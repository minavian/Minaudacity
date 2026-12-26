/*
 * Audacity: A Digital Audio Editor
 */
#pragma once

#include <QHash>
#include <QJsonArray>
#include <QJsonObject>
#include <QMetaMethod>
#include <QObject>
#include <QPointer>
#include <QSet>
#include <QTimer>
#include <qqmlintegration.h>

#include <functional>

class QAbstractItemModel;

namespace au::appshell {
//! NOTE catches any signal of any object, moc can't do that, so qt_metacall is done by hand
class SignalRelay : public QObject
{
public:
    using Handler = std::function<void (int slot, void** args)>;

    explicit SignalRelay(Handler handler, QObject* parent = nullptr);

    void listen(QObject* sender, int signalIndex);
    bool full() const;
    int qt_metacall(QMetaObject::Call call, int id, void** args) override;

private:
    Handler m_handler;
    int m_nextSlot = 0;
};

//! NOTE mirrors the c++ view models into the web page
//! page gets the properties, list rows and signals, and can call the invokables back
class WebBridge : public QObject
{
    Q_OBJECT
    QML_ELEMENT

    Q_PROPERTY(bool ready READ ready NOTIFY readyChanged)

public:
    explicit WebBridge(QObject* parent = nullptr);

    bool ready() const;

    Q_INVOKABLE void publish(const QString& name, QObject* object);
    Q_INVOKABLE void unpublish(const QString& name);
    //! NOTE before something it reads from goes away
    Q_INVOKABLE void forget(QObject* object);
    Q_INVOKABLE void emitToPage(const QString& name, const QVariant& data = QVariant());

    void receive(const QString& json, const QStringList& filePaths = {});

signals:
    void readyChanged();
    void outgoing(const QString& json);
    void pageEvent(const QString& name, const QVariant& data);

private:
    struct SlotInfo {
        int objectId = 0;
        int signalIndex = -1;
    };

    struct Entry {
        QPointer<QObject> object;
        QSet<int> dirty;                 // property indexes
        QHash<int, QJsonValue> lastSent; // by property index
        QMultiHash<int, int> notifiers;  // signal index -> property index
    };

    int idOf(QObject* object);
    static bool isMirrored(const QObject* object);
    void describe(int id, QObject* object);
    void watchModel(int id, QAbstractItemModel* model);
    QJsonArray rows(QAbstractItemModel* model, int first, int last);

    void onSignal(int slot, void** args);
    void onDestroyed(int id);

    void call(const QJsonObject& msg);
    void put(const QJsonObject& msg);

    QJsonValue toJson(const QVariant& value);
    QVariant fromJson(const QJsonValue& value, const QMetaType& type);

    void send(const QJsonObject& msg);
    void scheduleFlush();
    void flush();
    void reset();
    void reconnect();
    void addRelay();

    SignalRelay* m_relay = nullptr; // the one that isn't full yet
    QObject* m_watcher = nullptr; // owns the relays and the model connections, dropped as a whole on reload
    QVector<SlotInfo> m_slots;

    QHash<int, Entry> m_entries;
    QHash<QObject*, int> m_ids;
    QHash<QString, QPointer<QObject> > m_published;
    int m_nextId = 1;

    QJsonArray m_queue;
    QTimer m_flushTimer;
    bool m_ready = false;
};
}
