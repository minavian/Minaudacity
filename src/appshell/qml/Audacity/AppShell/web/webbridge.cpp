/*
 * Audacity: A Digital Audio Editor
 */
#include "webbridge.h"

#include <QAbstractItemModel>
#include <QColor>
#include <QElapsedTimer>
#include <QItemSelectionModel>
#include <QJsonDocument>
#include <QJSValue>
#include <QPoint>
#include <QQmlComponent>
#include <QQmlEngine>
#include <QQuickItem>
#include <QRect>
#include <QUrl>
#include <QWindow>

#include <cmath>

#include "projectscene/types/projectscenetypes.h"

#include "log.h"

using namespace au::appshell;

static constexpr int MAX_ARGS = 10;

//! NOTE pixel positions change on every scroll step, the page has its own layout and doesn't need them
static const QSet<QByteArray> SKIPPED_PROPERTIES {
    "x", "width", "leftVisibleMargin", "rightVisibleMargin", "visualWidth", "visualHeight",
    "frameEndTime", "selectionStartPosition", "selectionEndPosition", "selectedItemStartPosition", "selectedItemEndPosition",
    "startHorizontalScrollPosition", "horizontalScrollbarSize", "startVerticalScrollPosition", "verticalScrollbarSize",
    "positionX"
};

// ---- SignalRelay

SignalRelay::SignalRelay(Handler handler, QObject* parent)
    : QObject(parent), m_handler(std::move(handler))
{
}

void SignalRelay::listen(QObject* sender, int signalIndex)
{
    QMetaObject::connect(sender, signalIndex, this, QObject::staticMetaObject.methodCount() + m_nextSlot++, Qt::DirectConnection);
}

bool SignalRelay::full() const
{
    //! NOTE qt keeps this number in 16 bits, past that it starts over and the signal lands on another object
    return m_nextSlot >= 60000;
}

int SignalRelay::qt_metacall(QMetaObject::Call call, int id, void** args)
{
    id = QObject::qt_metacall(call, id, args);
    if (id < 0 || call != QMetaObject::InvokeMetaMethod) {
        return id;
    }

    m_handler(id, args);
    return -1;
}

// ---- WebBridge

WebBridge::WebBridge(QObject* parent)
    : QObject(parent)
{
    reconnect();

    m_flushTimer.setSingleShot(true);
    m_flushTimer.setInterval(0);
    connect(&m_flushTimer, &QTimer::timeout, this, &WebBridge::flush);
}

void WebBridge::reconnect()
{
    //! NOTE new receivers instead of disconnecting object by object, that took seconds w/ all the menus
    delete m_watcher;
    m_slots.clear();
    m_watcher = new QObject(this);
    addRelay();
}

void WebBridge::addRelay()
{
    const int first = m_slots.size();
    m_relay = new SignalRelay([this, first](int slot, void** args) { onSignal(first + slot, args); }, m_watcher);
}

bool WebBridge::ready() const
{
    return m_ready;
}

void WebBridge::publish(const QString& name, QObject* object)
{
    m_published[name] = object;

    if (m_ready) {
        const int id = idOf(object);
        send({ { "t", "name" }, { "name", name }, { "id", id } });
    }
}

void WebBridge::unpublish(const QString& name)
{
    if (m_published.remove(name) && m_ready) {
        send({ { "t", "name" }, { "name", name }, { "id", 0 } });
    }
}

void WebBridge::forget(QObject* object)
{
    if (!object) {
        return;
    }

    for (QObject* child : object->findChildren<QObject*>(Qt::FindDirectChildrenOnly)) {
        forget(child);
    }

    if (const int id = m_ids.take(object)) {
        onDestroyed(id);
    }
}

void WebBridge::emitToPage(const QString& name, const QVariant& data)
{
    if (m_ready) {
        send({ { "t", "event" }, { "name", name }, { "data", toJson(data) } });
    }
}

bool WebBridge::isMirrored(const QObject* object)
{
    if (!object || qobject_cast<const QQuickItem*>(object) || qobject_cast<const QWindow*>(object)
        || qobject_cast<const QQmlEngine*>(object) || qobject_cast<const QQmlComponent*>(object)
        || qobject_cast<const QItemSelectionModel*>(object)) {
        return false;
    }

    //! NOTE qml keyboard navigation stays on the qml side
    return !QByteArray(object->metaObject()->className()).startsWith("muse::ui::");
}

int WebBridge::idOf(QObject* object)
{
    if (!isMirrored(object)) {
        return 0;
    }

    const auto it = m_ids.constFind(object);
    if (it != m_ids.constEnd()) {
        return it.value();
    }

    const int id = m_nextId++;
    m_ids.insert(object, id);
    m_entries[id].object = object;

    connect(object, &QObject::destroyed, m_watcher, [this, id, object]() {
        m_ids.remove(object);
        onDestroyed(id);
    });

    describe(id, object);
    return id;
}

void WebBridge::describe(int id, QObject* object)
{
    const QMetaObject* meta = object->metaObject();

    QJsonObject props;
    for (int i = QObject::staticMetaObject.propertyCount(); i < meta->propertyCount(); ++i) {
        const QMetaProperty property = meta->property(i);
        if (!property.isReadable() || SKIPPED_PROPERTIES.contains(property.name())) {
            continue;
        }

        const QJsonValue value = toJson(property.read(object));
        props.insert(QString::fromLatin1(property.name()), value);

        Entry& entry = m_entries[id];
        entry.lastSent.insert(i, value);
        if (property.hasNotifySignal()) {
            entry.notifiers.insert(property.notifySignalIndex(), i);
        }
    }

    auto* model = qobject_cast<QAbstractItemModel*>(object);
    const int firstMethod = model ? QAbstractItemModel::staticMetaObject.methodCount() : QObject::staticMetaObject.methodCount();

    for (int i = firstMethod; i < meta->methodCount(); ++i) {
        if (meta->method(i).methodType() != QMetaMethod::Signal) {
            continue;
        }

        if (m_relay->full()) {
            addRelay();
        }
        m_relay->listen(object, i);
        m_slots.append({ id, i });
    }

    QJsonObject msg { { "t", "obj" }, { "id", id }, { "cls", QString::fromLatin1(meta->className()) }, { "p", props } };
    if (model) {
        msg.insert("rows", rows(model, 0, model->rowCount() - 1));
    }
    send(msg);

    if (model) {
        watchModel(id, model);
    }
}

QJsonArray WebBridge::rows(QAbstractItemModel* model, int first, int last)
{
    const QHash<int, QByteArray> roles = model->roleNames();

    QJsonArray result;
    for (int row = first; row <= last; ++row) {
        const QModelIndex index = model->index(row, 0);
        QJsonObject obj;
        for (auto it = roles.constBegin(); it != roles.constEnd(); ++it) {
            const QVariant value = model->data(index, it.key());
            if (value.isValid()) {
                obj.insert(QString::fromLatin1(it.value()), toJson(value));
            }
        }
        result.append(obj);
    }
    return result;
}

void WebBridge::watchModel(int id, QAbstractItemModel* model)
{
    auto resend = [this, id, model]() {
        send({ { "t", "rows" }, { "id", id }, { "rows", rows(model, 0, model->rowCount() - 1) } });
    };

    connect(model, &QAbstractItemModel::modelReset, m_watcher, resend);
    connect(model, &QAbstractItemModel::rowsMoved, m_watcher, resend);
    connect(model, &QAbstractItemModel::layoutChanged, m_watcher, resend);

    connect(model, &QAbstractItemModel::rowsInserted, m_watcher, [this, id, model](const QModelIndex&, int first, int last) {
        send({ { "t", "ins" }, { "id", id }, { "at", first }, { "rows", rows(model, first, last) } });
    });

    connect(model, &QAbstractItemModel::rowsRemoved, m_watcher, [this, id](const QModelIndex&, int first, int last) {
        send({ { "t", "del" }, { "id", id }, { "at", first }, { "n", last - first + 1 } });
    });

    connect(model, &QAbstractItemModel::dataChanged, m_watcher, [this, id, model](const QModelIndex& from, const QModelIndex& to) {
        if (from.isValid() && to.isValid()) {
            send({ { "t", "chg" }, { "id", id }, { "at", from.row() }, { "rows", rows(model, from.row(), to.row()) } });
        }
    });
}

void WebBridge::onSignal(int slot, void** args)
{
    const SlotInfo info = m_slots.value(slot);
    const auto it = m_entries.find(info.objectId);
    if (it == m_entries.end() || !it->object) {
        return;
    }

    const auto properties = it->notifiers.values(info.signalIndex);
    if (!properties.isEmpty()) {
        for (int index : properties) {
            it->dirty.insert(index);
        }
        scheduleFlush();
        return;
    }

    // what's left of "...Changed" belongs to skipped properties
    const QMetaMethod method = it->object->metaObject()->method(info.signalIndex);
    if (method.parameterCount() == 0 && method.name().endsWith("Changed") && method.name() != "contentChanged") {
        return;
    }

    QJsonArray values;
    for (int i = 0; i < method.parameterCount(); ++i) {
        values.append(toJson(QVariant(method.parameterMetaType(i), args[i + 1])));
    }

    send({ { "t", "sig" }, { "id", info.objectId }, { "name", QString::fromLatin1(method.name()) }, { "a", values } });
}

void WebBridge::onDestroyed(int id)
{
    if (m_entries.remove(id)) {
        send({ { "t", "gone" }, { "id", id } });
    }
}

QJsonValue WebBridge::toJson(const QVariant& value)
{
    if (!value.isValid() || value.isNull()) {
        return QJsonValue::Null;
    }

    const QMetaType type = value.metaType();

    if (type.flags() & QMetaType::PointerToQObject) {
        const int id = idOf(value.value<QObject*>());
        return id ? QJsonValue(QJsonObject { { "$o", id } }) : QJsonValue(QJsonValue::Null);
    }

    if (type.flags() & QMetaType::IsEnumeration) {
        return value.toInt();
    }

    if (type == QMetaType::fromType<projectscene::TrackItemKey>()) {
        const auto key = value.value<projectscene::TrackItemKey>();
        return QJsonObject { { "$k", QJsonArray { double(key.key.trackId), double(key.key.itemId) } } };
    }

    if (type == QMetaType::fromType<projectscene::TrackItemTime>()) {
        //! NOTE only the real clip time, the visible part changes on every scroll and the page works it out itself
        const auto time = value.value<projectscene::TrackItemTime>();
        return QJsonObject { { "start", time.startTime }, { "end", time.endTime } };
    }

    if (type == QMetaType::fromType<QJSValue>()) {
        return toJson(value.value<QJSValue>().toVariant());
    }

    switch (type.id()) {
    case QMetaType::Bool:
        return value.toBool();
    case QMetaType::Double:
    case QMetaType::Float: {
        const double number = value.toDouble();
        return std::isfinite(number) ? QJsonValue(number) : QJsonValue(QJsonValue::Null);
    }
    case QMetaType::Int:
    case QMetaType::UInt:
    case QMetaType::Short:
    case QMetaType::UShort:
    case QMetaType::Long:
    case QMetaType::ULong:
    case QMetaType::LongLong:
    case QMetaType::ULongLong:
    case QMetaType::Char:
    case QMetaType::UChar:
    case QMetaType::SChar:
        return value.toDouble();
    case QMetaType::QString:
    case QMetaType::QByteArray:
    case QMetaType::QUrl:
        return value.toString();
    case QMetaType::QColor: {
        const QColor color = value.value<QColor>();
        return QString("rgba(%1,%2,%3,%4)").arg(color.red()).arg(color.green()).arg(color.blue()).arg(color.alphaF());
    }
    case QMetaType::QPoint:
    case QMetaType::QPointF: {
        const QPointF point = value.toPointF();
        return QJsonObject { { "x", point.x() }, { "y", point.y() } };
    }
    case QMetaType::QRect:
    case QMetaType::QRectF: {
        const QRectF rect = value.toRectF();
        return QJsonObject { { "x", rect.x() }, { "y", rect.y() }, { "w", rect.width() }, { "h", rect.height() } };
    }
    default:
        break;
    }

    if (type.id() == QMetaType::QVariantMap || type.id() == QMetaType::QVariantHash) {
        QJsonObject result;
        const QVariantMap map = value.toMap();
        for (auto it = map.constBegin(); it != map.constEnd(); ++it) {
            result.insert(it.key(), toJson(it.value()));
        }
        return result;
    }

    if (value.canConvert<QVariantList>()) {
        QJsonArray result;
        const QVariantList list = value.toList();
        for (const QVariant& item : list) {
            result.append(toJson(item));
        }
        return result;
    }

    if (value.canConvert<QString>()) {
        return value.toString();
    }

    return QJsonValue::Null;
}

QVariant WebBridge::fromJson(const QJsonValue& value, const QMetaType& type)
{
    QVariant result;

    if (value.isObject()) {
        const QJsonObject obj = value.toObject();
        if (obj.contains("$o")) {
            QObject* object = m_entries.value(obj.value("$o").toInt()).object;
            result = QVariant::fromValue(object);
        } else if (obj.contains("$k")) {
            const QJsonArray key = obj.value("$k").toArray();
            result = QVariant::fromValue(projectscene::TrackItemKey(trackedit::TrackItemKey(
                                                                        trackedit::TrackId(key.at(0).toDouble()),
                                                                        trackedit::TrackItemId(key.at(1).toDouble()))));
        } else if (obj.contains("x") && obj.contains("y") && obj.size() == 2) {
            const QPointF point(obj.value("x").toDouble(), obj.value("y").toDouble());
            result = type.id() == QMetaType::QPoint ? QVariant(point.toPoint()) : QVariant(point);
        } else {
            result = obj.toVariantMap();
        }
    } else if (value.isArray()) {
        QVariantList list;
        const QJsonArray array = value.toArray();
        for (const QJsonValue& item : array) {
            list << fromJson(item, QMetaType::fromType<QVariant>());
        }
        result = list;
    } else {
        result = value.toVariant();
    }

    if (!type.isValid() || type.id() == QMetaType::QVariant || result.metaType() == type) {
        return result;
    }

    if (type.id() == QMetaType::QUrl) {
        return QUrl(value.toString());
    }

    if (type.flags() & QMetaType::IsEnumeration) {
        QVariant converted(QMetaType::fromType<int>());
        converted = value.toInt();
        if (converted.convert(type)) {
            return converted;
        }

        // class enums that aren't registered don't convert, copy the number over
        const int number = value.toInt();
        QVariant raw(type);
        memcpy(raw.data(), &number, std::min<size_t>(sizeof(number), type.sizeOf()));
        return raw;
    }

    if (!result.convert(type)) {
        return QVariant(type);
    }

    return result;
}

void WebBridge::receive(const QString& json, const QStringList& filePaths)
{
    const QJsonDocument document = QJsonDocument::fromJson(json.toUtf8());
    const QJsonArray messages = document.isArray() ? document.array() : QJsonArray { document.object() };

    for (const QJsonValue& item : messages) {
        const QJsonObject msg = item.toObject();
        const QString type = msg.value("t").toString();

        if (type == "hello") {
            reset();
        } else if (type == "call") {
            call(msg);
        } else if (type == "put") {
            put(msg);
        } else if (type == "event") {
            QVariant data = fromJson(msg.value("data"), QMetaType::fromType<QVariant>());
            if (!filePaths.isEmpty()) {
                QVariantMap map = data.toMap();
                map.insert("paths", filePaths);
                data = map;
            }
            emit pageEvent(msg.value("name").toString(), data);
        }
    }
}

void WebBridge::call(const QJsonObject& msg)
{
    const int callId = msg.value("call").toInt();
    const QByteArray name = msg.value("m").toString().toLatin1();
    const QJsonArray args = msg.value("a").toArray();

    auto answer = [this, callId](const QJsonValue& value, const QString& error = QString()) {
        if (!callId) {
            return;
        }
        QJsonObject res { { "t", "res" }, { "call", callId }, { "v", value } };
        if (!error.isEmpty()) {
            res.insert("e", error);
        }
        send(res);
    };

    QPointer<QObject> object = m_entries.value(msg.value("id").toInt()).object;
    if (!object) {
        answer(QJsonValue::Null, "gone");
        return;
    }

    const QMetaObject* meta = object->metaObject();
    for (int i = meta->methodCount() - 1; i >= QObject::staticMetaObject.methodCount(); --i) {
        const QMetaMethod method = meta->method(i);
        if (method.name() != name || method.parameterCount() != args.size() || method.methodType() == QMetaMethod::Signal
            || method.access() != QMetaMethod::Public || args.size() > MAX_ARGS) {
            continue;
        }

        //! NOTE the values have to outlive the call, the arguments only point at them
        QVariantList values;
        for (int a = 0; a < args.size(); ++a) {
            values << fromJson(args.at(a), method.parameterMetaType(a));
        }

        const QMetaType returnType = method.returnMetaType();
        const bool hasResult = returnType.isValid() && returnType.id() != QMetaType::Void;
        const bool returnsVariant = returnType.id() == QMetaType::QVariant;
        QVariant result = hasResult && !returnsVariant ? QVariant(returnType) : QVariant();

        //! NOTE called by index, invoke() compares type names and refuses aliases like ClipKey
        void* argv[MAX_ARGS + 1] { returnsVariant ? static_cast<void*>(&result) : result.data() };
        bool ok = true;
        for (int a = 0; a < values.size(); ++a) {
            const QMetaType type = method.parameterMetaType(a);
            if (type.id() == QMetaType::QVariant) {
                argv[a + 1] = &values[a];
                continue;
            }
            ok = ok && values[a].metaType() == type;
            argv[a + 1] = values[a].data();
        }

        QElapsedTimer timer;
        timer.start();
        if (ok) {
            QMetaObject::metacall(object, QMetaObject::InvokeMetaMethod, i, argv);
        } else {
            LOGW() << "wrong arguments from the page: " << meta->className() << "." << name;
        }
        if (timer.elapsed() > 100) {
            LOGI() << "slow call: " << meta->className() << "." << name << " " << timer.elapsed() << " ms";
        }
        answer(ok && hasResult ? toJson(result) : QJsonValue(QJsonValue::Null), ok ? QString() : "wrong arguments");
        return;
    }

    LOGW() << "no method for the page call: " << meta->className() << "." << name << " args: " << args.size();
    answer(QJsonValue::Null, "no method");
}

void WebBridge::put(const QJsonObject& msg)
{
    QPointer<QObject> object = m_entries.value(msg.value("id").toInt()).object;
    if (!object) {
        return;
    }

    const int index = object->metaObject()->indexOfProperty(msg.value("p").toString().toLatin1().constData());
    if (index < 0) {
        LOGW() << "no property for the page: " << msg.value("p").toString();
        return;
    }

    const QMetaProperty property = object->metaObject()->property(index);
    property.write(object, fromJson(msg.value("v"), property.metaType()));
}

void WebBridge::send(const QJsonObject& msg)
{
    m_queue.append(msg);
    scheduleFlush();
}

void WebBridge::scheduleFlush()
{
    if (m_ready && !m_flushTimer.isActive()) {
        m_flushTimer.start();
    }
}

void WebBridge::flush()
{
    if (!m_ready) {
        return;
    }

    //! NOTE reading a property can add new objects, so take the ids first
    const QList<int> ids = m_entries.keys();
    for (int id : ids) {
        const auto it = m_entries.find(id);
        if (it == m_entries.end() || it->dirty.isEmpty()) {
            continue;
        }

        const QSet<int> dirty = std::exchange(it->dirty, {});
        QPointer<QObject> object = it->object;
        if (!object) {
            continue;
        }

        QJsonObject props;
        for (int index : dirty) {
            const QMetaProperty property = object->metaObject()->property(index);
            const QJsonValue value = toJson(property.read(object));

            Entry& entry = m_entries[id];
            if (entry.lastSent.value(index, QJsonValue::Undefined) == value) {
                continue;
            }
            entry.lastSent.insert(index, value);
            props.insert(QString::fromLatin1(property.name()), value);
        }

        if (!props.isEmpty()) {
            m_queue.append(QJsonObject { { "t", "set" }, { "id", id }, { "p", props } });
        }
    }

    if (m_queue.isEmpty()) {
        return;
    }

    const QJsonArray queue = std::exchange(m_queue, QJsonArray());
    emit outgoing(QString::fromUtf8(QJsonDocument(queue).toJson(QJsonDocument::Compact)));
}

void WebBridge::reset()
{
    // page (re)loaded, start over
    reconnect();
    m_ids.clear();
    m_entries.clear();
    m_queue = QJsonArray();

    m_ready = true;

    QElapsedTimer timer;
    timer.start();

    for (auto it = m_published.constBegin(); it != m_published.constEnd(); ++it) {
        if (it.value()) {
            const int id = idOf(it.value());
            send({ { "t", "name" }, { "name", it.key() }, { "id", id } });
        }
    }
    send({ { "t", "ready" } });
    LOGI() << "page connected, " << m_entries.size() << " objects in " << timer.elapsed() << " ms";

    emit readyChanged();
}
