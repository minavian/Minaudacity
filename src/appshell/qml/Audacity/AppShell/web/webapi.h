/*
 * Audacity: A Digital Audio Editor
 */
#pragma once

#include <QObject>
#include <QVariantMap>
#include <qqmlintegration.h>

#include "framework/actions/iactionsdispatcher.h"
#include "framework/actions/actionable.h"
#include "framework/global/async/asyncable.h"
#include "framework/global/modularity/ioc.h"
#include "framework/shortcuts/ishortcutscontroller.h"
#include "framework/shortcuts/ishortcutsregister.h"
#include "framework/ui/iuiactionsregister.h"
#include "framework/ui/iuiconfiguration.h"

#include "appshell/iapplicationactioncontroller.h"
#include "context/iglobalcontext.h"
#include "effects/effects_base/ieffectinstancesregister.h"
#include "effects/effects_base/ieffectsproviderinitializer.h"
#include "effects/effects_base/igainpreview.h"
#include "project/ithumbnailcreator.h"
#include "projectscene/iprojectsceneconfiguration.h"
#include "record/irecordconfiguration.h"
#include "record/irecordcontroller.h"
#include "trackedit/iprojecthistory.h"
#include "trackedit/itrackeditconfiguration.h"

namespace au::appshell {
//! NOTE the few things the page needs that no view model has
class WebApi : public QObject, public muse::Contextable, public muse::async::Asyncable, public muse::actions::Actionable
{
    Q_OBJECT
    QML_ELEMENT

    Q_PROPERTY(bool hasProject READ hasProject NOTIFY projectChanged)
    Q_PROPERTY(QString projectName READ projectName NOTIFY projectChanged)
    Q_PROPERTY(bool needSave READ needSave NOTIFY projectChanged)
    Q_PROPERTY(double totalTime READ totalTime NOTIFY audioChanged)
    Q_PROPERTY(int audioVersion READ audioVersion NOTIFY audioChanged)
    Q_PROPERTY(double playPosition READ playPosition NOTIFY playPositionChanged)
    Q_PROPERTY(double tempo READ tempo NOTIFY timeSignatureChanged)
    Q_PROPERTY(int beatsUpper READ beatsUpper NOTIFY timeSignatureChanged)
    Q_PROPERTY(int beatsLower READ beatsLower NOTIFY timeSignatureChanged)

    Q_PROPERTY(QVariantMap shortcuts READ shortcuts NOTIFY shortcutsChanged)
    Q_PROPERTY(bool dark READ dark WRITE setDark NOTIFY themeChanged)
    Q_PROPERTY(bool highContrast READ highContrast NOTIFY themeChanged)
    Q_PROPERTY(bool reducedMotion READ reducedMotion WRITE setReducedMotion NOTIFY themeChanged)
    Q_PROPERTY(QVariantList clipColors READ clipColors NOTIFY themeChanged)
    Q_PROPERTY(QString fontFamily READ fontFamily NOTIFY fontChanged)
    Q_PROPERTY(double textScale READ textScale NOTIFY fontChanged)
    Q_PROPERTY(bool plainClips READ plainClips WRITE setPlainClips NOTIFY themeChanged)
    Q_PROPERTY(QString signalColor READ signalColor WRITE setSignalColor NOTIFY themeChanged)
    Q_PROPERTY(QVariantList signalColors READ signalColors CONSTANT)

    Q_PROPERTY(bool simple READ simple WRITE setSimple NOTIFY simpleChanged)
    Q_PROPERTY(bool wordsWritten READ wordsWritten CONSTANT)
    Q_PROPERTY(bool greeted READ greeted WRITE setGreeted NOTIFY greetedChanged)
    Q_PROPERTY(QString startAnimation READ startAnimation WRITE setStartAnimation NOTIFY startAnimationChanged)
    Q_PROPERTY(bool buttonInView READ buttonInView WRITE setButtonInView NOTIFY buttonInViewChanged)
    Q_PROPERTY(QString secondMicrophone READ secondMicrophone WRITE setSecondMicrophone NOTIFY secondMicrophoneChanged)
    Q_PROPERTY(bool computerSound READ computerSound WRITE setComputerSound NOTIFY computerSoundChanged)
    Q_PROPERTY(bool recordingPaused READ recordingPaused NOTIFY recordingChanged)
    Q_PROPERTY(QVariantMap gainPreview READ gainPreviewState NOTIFY gainPreviewChanged)

    muse::GlobalInject<muse::ui::IUiConfiguration> uiConfiguration;
    muse::GlobalInject<projectscene::IProjectSceneConfiguration> projectSceneConfiguration;
    muse::GlobalInject<effects::IGainPreview> gainPreview;
    muse::GlobalInject<effects::IEffectInstancesRegister> effectInstances;
    muse::GlobalInject<trackedit::ITrackeditConfiguration> trackeditConfiguration;
    muse::GlobalInject<record::IRecordConfiguration> recordConfiguration;

    muse::ContextInject<muse::actions::IActionsDispatcher> dispatcher { this };
    muse::ContextInject<muse::ui::IUiActionsRegister> actionsRegister { this };
    muse::ContextInject<muse::shortcuts::IShortcutsController> shortcutsController { this };
    muse::ContextInject<muse::shortcuts::IShortcutsRegister> shortcutsRegister { this };
    muse::ContextInject<context::IGlobalContext> globalContext { this };
    muse::ContextInject<trackedit::IProjectHistory> projectHistory { this };
    muse::ContextInject<project::IThumbnailCreator> thumbnailCreator { this };
    muse::ContextInject<IApplicationActionController> applicationActionController { this };
    muse::ContextInject<record::IRecordController> recordController { this };
    muse::ContextInject<effects::IEffectsProviderInitializer> effectsProviderInitializer { this };

public:
    explicit WebApi(QObject* parent = nullptr);

    bool hasProject() const;
    QString projectName() const;
    bool needSave() const;
    double totalTime() const;
    int audioVersion() const;
    double playPosition() const;
    double tempo() const;
    int beatsUpper() const;
    int beatsLower() const;

    QVariantMap shortcuts() const;
    bool dark() const;
    void setDark(bool dark);
    bool highContrast() const;
    bool reducedMotion() const;
    void setReducedMotion(bool reduced);
    QVariantList clipColors() const;
    bool plainClips() const;
    void setPlainClips(bool plain);
    QString fontFamily() const;
    double textScale() const;

    //! NOTE pink, blue and so on, the list has both cuts of each
    QString signalColor() const;
    void setSignalColor(const QString& name);
    QVariantList signalColors() const;

    //! NOTE only a record button and the tracks, the rest is put away
    bool simple() const;
    void setSimple(bool simple);

    //! NOTE the exe has written the words of the first look already
    bool wordsWritten() const;

    //! NOTE advanced mode asked its few questions already, the start asks nothing
    bool greeted() const;
    void setGreeted(bool greeted);

    //! NOTE how the sentence turns into the tracks in simple mode, the page knows the names, see starts.js
    QString startAnimation() const;
    void setStartAnimation(const QString& name);

    //! NOTE the record button stays in the part of the window that is on the screen
    bool buttonInView() const;
    void setButtonInView(bool on);

    //! NOTE what the computer plays is recorded too, on its own track
    bool computerSound() const;
    void setComputerSound(bool on);

    //! NOTE records at the same time as the first one, on its own track, empty is off
    QString secondMicrophone() const;
    void setSecondMicrophone(const QString& id);
    Q_INVOKABLE QVariantList secondMicrophones() const;

    bool recordingPaused() const;

    //! NOTE what amplify would do to the sound while its window is open
    QVariantMap gainPreviewState() const;

    Q_INVOKABLE void init();

    Q_INVOKABLE void dispatch(const QString& action);
    Q_INVOKABLE void askAboutNewPlugins();
    Q_INVOKABLE bool actionEnabled(const QString& action) const;
    Q_INVOKABLE void setTempo(double tempo);
    Q_INVOKABLE void setTimeSignature(int upper, int lower);
    Q_INVOKABLE QString effectOf(int instanceId) const;
    Q_INVOKABLE bool setRow(QObject* model, int row, const QString& role, const QVariant& value);
    Q_INVOKABLE void activateShortcut(const QString& sequence);

    //! NOTE files dropped outside of the tracks, projects open, audio becomes a new project
    Q_INVOKABLE void openFiles(const QStringList& paths);

    //! NOTE answer to pictureRequested, png as base64, empty when there is nothing to show
    Q_INVOKABLE void setPicture(const QString& png);

    //! NOTE keys are pressed in the page process, qt has to be told about ctrl/shift/alt
    Q_INVOKABLE void setModifiers(bool ctrl, bool shift, bool alt);

signals:
    void historyRequested();
    void pictureRequested();
    void projectChanged();
    void audioChanged();
    void playPositionChanged();
    void timeSignatureChanged();
    void shortcutsChanged();
    void themeChanged();
    void fontChanged();
    void simpleChanged();
    void greetedChanged();
    void startAnimationChanged();
    void buttonInViewChanged();
    void computerSoundChanged();
    void secondMicrophoneChanged();
    void recordingChanged();
    void gainPreviewChanged();

private:
    void splitDeleteKeys();
    void onProjectChanged();

    int m_audioVersion = 0;
    Qt::KeyboardModifiers m_modifiers;
};
}
