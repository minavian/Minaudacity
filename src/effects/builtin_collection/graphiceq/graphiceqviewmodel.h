/*
 * Audacity: A Digital Audio Editor
 */
#pragma once

#include "effects/builtin/view/builtineffectmodel.h"
#include "../common/params.h"

#include <QVariantList>

namespace au::effects {
class GraphicEq;
class GraphicEqBandsModel;
class GraphicEqViewModel : public BuiltinEffectModel
{
    Q_OBJECT
    Q_PROPERTY(GraphicEqBandsModel * bandsModel READ bandsModel NOTIFY bandsModelChanged FINAL)
    Q_PROPERTY(double minDbGain READ minDbGain CONSTANT FINAL)
    Q_PROPERTY(double maxDbGain READ maxDbGain CONSTANT FINAL)

public:
    GraphicEqViewModel(QObject* parent, int instanceId);

    GraphicEqBandsModel* bandsModel() const;
    double minDbGain() const;
    double maxDbGain() const;

    // how loud the sound is from deep to high, dB, nothing given means all that is picked
    Q_INVOKABLE QVariantList soundOf(double from = -1.0, double to = -1.0) const;

signals:
    void bandsModelChanged();

private:
    void doReload() override;

    GraphicEqBandsModel* const mBandsModel;
};

class GraphicEqViewModelFactory : public EffectViewModelFactory<GraphicEqViewModel>
{
};
}
