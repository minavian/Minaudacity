/*
 * Audacity: A Digital Audio Editor
 */
#pragma once

#include <QObject>
#include <QString>

namespace au::appshell {
class WebLink : public QObject
{
    Q_OBJECT

public:
    explicit WebLink(QObject* parent = nullptr)
        : QObject(parent) {}

signals:
    void send(const QString& json, int files);
    void deliver(const QString& json);

public slots:
    void post(const QString& json, int files)
    {
        emit send(json, files);
    }
};
}
