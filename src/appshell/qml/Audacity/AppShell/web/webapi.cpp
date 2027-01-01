/*
 * Audacity: A Digital Audio Editor
 */
#include "webapi.h"

#include <QAbstractItemModel>
#include <QColor>
#include <QDropEvent>
#include <QGuiApplication>
#include <QMimeData>
#include <QQuickWindow>
#include <qpa/qwindowsysteminterface.h>

#include "framework/global/containers.h"
#include "framework/global/settings.h"
#include "framework/shortcuts/shortcutcontext.h"
#include "framework/ui/signalcolor.h"
#include "startwindow.h"
#include "trackedit/trackedittypes.h"

using namespace au::appshell;

static const muse::Settings::Key SIMPLE_KEY("appshell", "application/simpleMode");
static const muse::Settings::Key GREETED_KEY("appshell", "application/greeted");
static const muse::Settings::Key START_KEY("appshell", "application/startAnimation");
static const muse::Settings::Key IN_VIEW_KEY("appshell", "application/recordButtonInView");
static const muse::Settings::Key DELETE_KEYS_KEY("appshell", "application/deleteKeysSplit");

WebApi::WebApi(QObject* parent)
    : QObject(parent), muse::Contextable(muse::iocCtxForQmlObject(this))
{
}

void WebApi::init()
{
    globalContext()->currentProjectChanged().onNotify(this, [this]() { onProjectChanged(); });
    onProjectChanged();

    globalContext()->playbackState()->playbackPositionChanged().onReceive(this, [this](muse::secs_t) {
        emit playPositionChanged();
    });

    projectHistory()->historyChanged().onReceive(this, [this](auto) {
        ++m_audioVersion;
        emit audioChanged();
    });

    shortcutsRegister()->shortcutsChanged().onNotify(this, [this]() { splitDeleteKeys(); emit shortcutsChanged(); });
    uiConfiguration()->currentThemeChanged().onNotify(this, [this]() { emit themeChanged(); });
    uiConfiguration()->fontChanged().onNotify(this, [this]() { emit fontChanged(); });
    projectSceneConfiguration()->clipStyleChanged().onReceive(this, [this](auto) { emit themeChanged(); });

    muse::settings()->valueChanged(muse::ui::SIGNAL_COLOR_KEY).onReceive(this, [this](const muse::Val&) { emit themeChanged(); });
    muse::settings()->setDefaultValue(SIMPLE_KEY, muse::Val(true));
    muse::settings()->valueChanged(SIMPLE_KEY).onReceive(this, [this](const muse::Val&) { emit simpleChanged(); });
    muse::settings()->setDefaultValue(GREETED_KEY, muse::Val(false));
    muse::settings()->valueChanged(GREETED_KEY).onReceive(this, [this](const muse::Val&) { emit greetedChanged(); });
    muse::settings()->setDefaultValue(START_KEY, muse::Val(std::string("hush")));
    muse::settings()->valueChanged(START_KEY).onReceive(this, [this](const muse::Val&) { emit startAnimationChanged(); });
    muse::settings()->setDefaultValue(IN_VIEW_KEY, muse::Val(true));
    muse::settings()->valueChanged(IN_VIEW_KEY).onReceive(this, [this](const muse::Val&) { emit buttonInViewChanged(); });
    recordConfiguration()->isSystemSoundOnChanged().onNotify(this, [this]() { emit computerSoundChanged(); });
    recordConfiguration()->secondMicrophoneChanged().onNotify(this, [this]() { emit secondMicrophoneChanged(); });
    recordController()->isRecordingChanged().onNotify(this, [this]() { emit recordingChanged(); });
    gainPreview()->changed().onNotify(this, [this]() { emit gainPreviewChanged(); });

    thumbnailCreator()->captureThumbnailRequested().onNotify(this, [this]() { emit pictureRequested(); });

    dispatcher()->reg(this, "toggle-history", [this]() { emit historyRequested(); });

    splitDeleteKeys();

    emit shortcutsChanged();
    emit themeChanged();
    emit fontChanged();
    emit simpleChanged();
    emit greetedChanged();
    emit startAnimationChanged();
    emit buttonInViewChanged();
    emit computerSoundChanged();
    emit secondMicrophoneChanged();
}

// delete closes the gap and backspace leaves it, a setup saved before had both keys on one action. once only, after that it's up to them
void WebApi::splitDeleteKeys()
{
    muse::settings()->setDefaultValue(DELETE_KEYS_KEY, muse::Val(false));
    if (muse::settings()->value(DELETE_KEYS_KEY).toBool()) {
        return;
    }

    static const std::string CLOSE("action://delete"), LEAVE("delete-leave-gap"), BACKSPACE("Backspace");
    // the keys may be read a bit later than this starts, then it's called again
    if (!shortcutsRegister()->shortcut(CLOSE).isValid()) {
        return;
    }

    muse::settings()->setSharedValue(DELETE_KEYS_KEY, muse::Val(true));
    trackeditConfiguration()->setDeleteBehavior(trackedit::DeleteBehavior::CloseGap);
    trackeditConfiguration()->setCloseGapBehavior(trackedit::CloseGapBehavior::TrackRipple);

    if (!muse::contains(shortcutsRegister()->shortcut(CLOSE).sequences, BACKSPACE)) {
        return;
    }

    // all of them are saved, also the ones w/o a key, or a key somebody took away would be back
    muse::shortcuts::ShortcutList list;
    for (const muse::ui::UiAction& action : actionsRegister()->actionList()) {
        if (action.scCtx == muse::shortcuts::CTX_DISABLED) {
            continue;
        }

        muse::shortcuts::Shortcut shortcut = shortcutsRegister()->shortcut(action.code);
        if (!shortcut.isValid()) {
            shortcut.action = action.code;
            shortcut.context = action.scCtx;
        } else if (shortcut.action != action.code) {
            // it only borrows the key of another one
            continue;
        }
        if (action.code == CLOSE) {
            muse::remove(shortcut.sequences, BACKSPACE);
        } else if (action.code == LEAVE) {
            shortcut.sequences.push_back(BACKSPACE);
        }
        list.push_back(shortcut);
    }
    shortcutsRegister()->setShortcuts(list);
}

void WebApi::onProjectChanged()
{
    if (const auto project = globalContext()->currentProject()) {
        project->displayNameChanged().onNotify(this, [this]() { emit projectChanged(); }, Asyncable::Mode::SetReplace);
        project->needSave().notification.onNotify(this, [this]() { emit projectChanged(); }, Asyncable::Mode::SetReplace);
        if (const auto trackeditProject = project->trackeditProject()) {
            trackeditProject->timeSignatureChanged().onReceive(this, [this](const trackedit::TimeSignature&) {
                emit timeSignatureChanged();
            }, Asyncable::Mode::SetReplace);
        }
    }

    ++m_audioVersion;
    emit projectChanged();
    emit audioChanged();
    emit timeSignatureChanged();
}

bool WebApi::hasProject() const
{
    return globalContext()->currentProject() != nullptr;
}

QString WebApi::projectName() const
{
    const auto project = globalContext()->currentProject();
    return project ? project->title().toQString() : QString();
}

bool WebApi::needSave() const
{
    const auto project = globalContext()->currentProject();
    return project && project->needSave().val;
}

double WebApi::totalTime() const
{
    const auto project = globalContext()->currentTrackeditProject();
    return project ? double(project->totalTime()) : 0.0;
}

int WebApi::audioVersion() const
{
    return m_audioVersion;
}

double WebApi::playPosition() const
{
    return double(globalContext()->playbackState()->playbackPosition());
}

double WebApi::tempo() const
{
    const auto project = globalContext()->currentTrackeditProject();
    return project ? project->timeSignature().tempo : 120.0;
}

int WebApi::beatsUpper() const
{
    const auto project = globalContext()->currentTrackeditProject();
    return project ? project->timeSignature().upper : 4;
}

int WebApi::beatsLower() const
{
    const auto project = globalContext()->currentTrackeditProject();
    return project ? project->timeSignature().lower : 4;
}

QVariantMap WebApi::shortcuts() const
{
    // sequence -> does it repeat while the key is held
    QVariantMap result;
    for (const muse::shortcuts::Shortcut& shortcut : shortcutsRegister()->shortcuts()) {
        for (const std::string& sequence : shortcut.sequences) {
            const QString key = QString::fromStdString(sequence);
            result[key] = result.value(key, true).toBool() && shortcut.autoRepeat;
        }
    }
    return result;
}

bool WebApi::dark() const
{
    return uiConfiguration()->isDarkMode();
}

void WebApi::setDark(bool dark)
{
    uiConfiguration()->setIsDarkMode(dark);
}

bool WebApi::highContrast() const
{
    return uiConfiguration()->isHighContrast();
}

bool WebApi::reducedMotion() const
{
    return uiConfiguration()->isReducedMotion();
}

void WebApi::setReducedMotion(bool reduced)
{
    uiConfiguration()->setIsReducedMotion(reduced);
}

QString WebApi::fontFamily() const
{
    return QString::fromStdString(uiConfiguration()->fontFamily());
}

double WebApi::textScale() const
{
    // the page is drawn for the default size
    static constexpr double DEFAULT_SIZE = 12.0;
    return uiConfiguration()->fontSize() / DEFAULT_SIZE;
}

bool WebApi::plainClips() const
{
    return projectSceneConfiguration()->clipStyle() == projectscene::ClipStyles::Style::CLASSIC;
}

void WebApi::setPlainClips(bool plain)
{
    using projectscene::ClipStyles;
    projectSceneConfiguration()->setClipStyle(plain ? ClipStyles::Style::CLASSIC : ClipStyles::Style::COLORFUL);
}

QVariantList WebApi::clipColors() const
{
    QVariantList result;
    const auto& extra = uiConfiguration()->currentTheme().extra;
    for (int i = 1; i <= trackedit::CLIP_COLOR_COUNT; ++i) {
        result << extra.value(QString("clip_color_%1").arg(i));
    }
    return result;
}

QString WebApi::signalColor() const
{
    return muse::ui::pickedSignal().name;
}

void WebApi::setSignalColor(const QString& name)
{
    muse::settings()->setSharedValue(muse::ui::SIGNAL_COLOR_KEY, muse::Val(name.toStdString()));
}

QVariantList WebApi::signalColors() const
{
    QVariantList result;
    for (const muse::ui::SignalColor& color : muse::ui::SIGNAL_COLORS) {
        result << QVariantMap { { "name", color.name }, { "pastel", color.pastel } };
    }
    return result;
}

bool WebApi::wordsWritten() const
{
    return startWindow.plays;
}

bool WebApi::simple() const
{
    return muse::settings()->value(SIMPLE_KEY).toBool();
}

void WebApi::setSimple(bool simple)
{
    muse::settings()->setSharedValue(SIMPLE_KEY, muse::Val(simple));
}

void WebApi::askAboutNewPlugins()
{
    effectsProviderInitializer()->askAboutNewPlugins();
}

bool WebApi::greeted() const
{
    return muse::settings()->value(GREETED_KEY).toBool();
}

void WebApi::setGreeted(bool greeted)
{
    muse::settings()->setSharedValue(GREETED_KEY, muse::Val(greeted));
}

QString WebApi::startAnimation() const
{
    return muse::settings()->value(START_KEY).toQString();
}

void WebApi::setStartAnimation(const QString& name)
{
    muse::settings()->setSharedValue(START_KEY, muse::Val(name.toStdString()));
}

bool WebApi::buttonInView() const
{
    return muse::settings()->value(IN_VIEW_KEY).toBool();
}

void WebApi::setButtonInView(bool on)
{
    muse::settings()->setSharedValue(IN_VIEW_KEY, muse::Val(on));
}

bool WebApi::computerSound() const
{
    return recordConfiguration()->isSystemSoundOn();
}

void WebApi::setComputerSound(bool on)
{
    recordConfiguration()->setIsSystemSoundOn(on);
}

QString WebApi::secondMicrophone() const
{
    return QString::fromStdString(recordConfiguration()->secondMicrophone());
}

void WebApi::setSecondMicrophone(const QString& id)
{
    recordConfiguration()->setSecondMicrophone(id.toStdString());
}

QVariantList WebApi::secondMicrophones() const
{
    QVariantList result;
    for (const record::Microphone& microphone : recordConfiguration()->secondMicrophones()) {
        result.append(QVariantMap { { "value", QString::fromStdString(microphone.id) }, { "title", QString::fromStdString(microphone.name) } });
    }
    return result;
}

QVariantMap WebApi::gainPreviewState() const
{
    const effects::IGainPreview::State& state = gainPreview()->state();
    QVariantList tracks;
    for (const long long id : state.tracks) {
        tracks << QVariant(id);
    }
    return {
        { "active", state.active }, { "gain", state.gain },
        { "from", state.from }, { "to", state.to }, { "tracks", tracks }
    };
}

bool WebApi::recordingPaused() const
{
    return recordController()->isRecordingPaused();
}

void WebApi::openFiles(const QStringList& paths)
{
    QList<QUrl> urls;
    for (const QString& path : paths) {
        urls << QUrl::fromLocalFile(path);
    }

    QMimeData mime;
    mime.setUrls(urls);
    QDropEvent event(QPointF(), Qt::CopyAction, &mime, Qt::LeftButton, Qt::NoModifier);
    applicationActionController()->onDropEvent(&event);
}

void WebApi::setPicture(const QString& png)
{
    const QByteArray data = QByteArray::fromBase64(png.toLatin1());
    thumbnailCreator()->onThumbnailCreated(std::vector<uint8_t>(data.begin(), data.end()));
}

void WebApi::dispatch(const QString& action)
{
    if (action.contains("://")) {
        dispatcher()->dispatch(muse::actions::ActionQuery(action.toStdString()));
    } else {
        dispatcher()->dispatch(action.toStdString());
    }
}

bool WebApi::actionEnabled(const QString& action) const
{
    return actionsRegister()->actionState(action.toStdString()).enabled;
}

void WebApi::setTempo(double tempo)
{
    if (const auto project = globalContext()->currentTrackeditProject()) {
        trackedit::TimeSignature signature = project->timeSignature();
        signature.tempo = tempo;
        project->setTimeSignature(signature);
    }
}

void WebApi::setTimeSignature(int upper, int lower)
{
    if (const auto project = globalContext()->currentTrackeditProject()) {
        trackedit::TimeSignature signature = project->timeSignature();
        signature.upper = upper;
        signature.lower = lower;
        project->setTimeSignature(signature);
    }
}

QString WebApi::effectOf(int instanceId) const
{
    return effectInstances()->effectIdByInstanceId(instanceId).toQString();
}

bool WebApi::setRow(QObject* model, int row, const QString& role, const QVariant& value)
{
    const auto list = qobject_cast<QAbstractItemModel*>(model);
    if (!list) {
        return false;
    }

    const int number = list->roleNames().key(role.toLatin1(), -1);
    return number >= 0 && list->setData(list->index(row, 0), value, number);
}

void WebApi::activateShortcut(const QString& sequence)
{
    shortcutsController()->activate(sequence.toStdString());
}

void WebApi::setModifiers(bool ctrl, bool shift, bool alt)
{
    Qt::KeyboardModifiers modifiers;
    modifiers.setFlag(Qt::ControlModifier, ctrl);
    modifiers.setFlag(Qt::ShiftModifier, shift);
    modifiers.setFlag(Qt::AltModifier, alt);

    if (modifiers == m_modifiers) {
        return;
    }

    const auto windows = QGuiApplication::topLevelWindows();
    QWindow* window = nullptr;
    for (QWindow* candidate : windows) {
        if (candidate->objectName() == "ApplicationWindow") {
            window = candidate;
            break;
        }
    }

    const Qt::KeyboardModifiers before = m_modifiers;
    m_modifiers = modifiers;
    if (!window) {
        return;
    }

    static const std::pair<Qt::KeyboardModifier, Qt::Key> KEYS[] {
        { Qt::ControlModifier, Qt::Key_Control }, { Qt::ShiftModifier, Qt::Key_Shift }, { Qt::AltModifier, Qt::Key_Alt }
    };
    for (const auto& [modifier, key] : KEYS) {
        if (modifiers.testFlag(modifier) != before.testFlag(modifier)) {
            QWindowSystemInterface::handleKeyEvent<QWindowSystemInterface::SynchronousDelivery>(
                window, modifiers.testFlag(modifier) ? QEvent::KeyPress : QEvent::KeyRelease, key, modifiers);
        }
    }
}
