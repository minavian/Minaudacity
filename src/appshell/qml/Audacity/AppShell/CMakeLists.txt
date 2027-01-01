muse_create_qml_module(appshell_qml FOR appshell)

qt_add_qml_module(appshell_qml
    URI Audacity.AppShell
    VERSION 1.0
    SOURCES
        aboutmodel.cpp
        aboutmodel.h
        appmenumodel.cpp
        appmenumodel.h
        DevTools/Settings/settingslistmodel.cpp
        DevTools/Settings/settingslistmodel.h
        DevTools/Table/tabletestsmodel.cpp
        DevTools/Table/tabletestsmodel.h
        FirstLaunchSetup/clipvisualizationpagemodel.cpp
        FirstLaunchSetup/clipvisualizationpagemodel.h
        FirstLaunchSetup/firstlaunchsetupmodel.cpp
        FirstLaunchSetup/firstlaunchsetupmodel.h
        FirstLaunchSetup/themespagemodel.cpp
        FirstLaunchSetup/themespagemodel.h
        FirstLaunchSetup/workspacelayoutpagemodel.cpp
        FirstLaunchSetup/workspacelayoutpagemodel.h
        FirstLaunchSetup/signinaudiocompagemodel.cpp
        FirstLaunchSetup/signinaudiocompagemodel.h
        FirstLaunchSetup/appupdateusageinfopagemodel.cpp
        FirstLaunchSetup/appupdateusageinfopagemodel.h
        framelesswindowmodel.cpp
        framelesswindowmodel.h
        maintoolbarmodel.cpp
        maintoolbarmodel.h
        mainwindowtitleprovider.cpp
        mainwindowtitleprovider.h
        projectpagemodel.cpp
        projectpagemodel.h
        PublishPage/publishtoolbarmodel.cpp
        PublishPage/publishtoolbarmodel.h
        windowdroparea.cpp
        windowdroparea.h
        welcomedialogmodel.cpp
        welcomedialogmodel.h
    QML_FILES
        AboutDialog.qml
        AboutDialogAudacityTab.qml
        AboutDialogPrivacyTab.qml
        AlphaWelcomePopup.qml
        AppWindow.qml
        DevTools/CrashHandler/CrashHandlerDevTools.qml
        DevTools/DevToolsMenu.qml
        DevTools/DevToolsPage.qml
        DevTools/Extensions/ExtensionsListView.qml
        DevTools/Gallery/GeneralComponentsGallery.qml
        DevTools/Interactive/InteractiveTests.qml
        DevTools/Interactive/SampleDialog.qml
        DevTools/KeyNav/KeyNavExample.qml
        DevTools/KeyNav/KeyNavSection.qml
        DevTools/KeyNav/KeyNavSubSection.qml
        DevTools/Preferences/SettingsPage.qml
        DevTools/Table/TableTests.qml
        FirstLaunchSetup/ClipVisualizationPage.qml
        FirstLaunchSetup/DoublePage.qml
        FirstLaunchSetup/FirstLaunchSetupDialog.qml
        FirstLaunchSetup/Page.qml
        FirstLaunchSetup/PlaybackPage.qml
        FirstLaunchSetup/ThemesPage.qml
        FirstLaunchSetup/TutorialsPage.qml
        FirstLaunchSetup/UnderConstructionPage.qml
        FirstLaunchSetup/WorkspaceLayoutPage.qml
        FirstLaunchSetup/SigninAudiocomPage.qml
        FirstLaunchSetup/AppUpdatesAndUsageInfoPage.qml
        SigninAudiocomDialog.qml
        HomePage/CloudItem.qml
        HomePage/HomeMenu.qml
        HomePage/HomePage.qml
        HomePage/PluginsPage.qml
        Main.qml
        Main.wasm.qml
        MainToolBar.qml
        platform/AppButtonBackground.qml
        platform/AppMenuBar.qml
        platform/PlatformMenuBar.qml
        ProjectPage/ProjectPage.qml
        ProjectPage/ProjectStatusBar.qml
        PublishPage/PublishPage.qml
        PublishPage/PublishToolBar.qml
        shared/AccentColorsList.qml
        shared/ThemeSamplesList.qml
        shared/internal/ThemeSample.qml
        WelcomeDialog.qml
        WindowContent.qml
    RESOURCES
        FirstLaunchSetup/resources/ClipVisuals_ClassicClips.png
        FirstLaunchSetup/resources/ClipVisuals_ColorfulClips.png
        FirstLaunchSetup/resources/MuseSounds.png
        FirstLaunchSetup/resources/UnderConstruction.png
        FirstLaunchSetup/resources/VideoTutorials.png
    IMPORTS
        TARGET muse_ui_qml
        TARGET muse_uicomponents_qml
        TARGET muse_cloud_qml
        TARGET muse_dockwindow_qml
        TARGET muse_diagnostics_qml
        TARGET muse_extensions_qml
        TARGET muse_learn_qml
        TARGET muse_shortcuts_qml
        TARGET muse_toast_qml
        TARGET muse_tours_qml
)

if (AU_BUILD_CLOUD_AUDIOCOM)
    qt_target_qml_sources(appshell_qml
        QML_FILES
            HomePage/AccountPage.qml
    )
endif()

if (OS_IS_MAC)
    qt_target_qml_sources(appshell_qml
        QML_FILES
            platform/mac/Main.qml
    )
elseif(OS_IS_WIN)
    qt_target_qml_sources(appshell_qml
        QML_FILES
            platform/win/AppSystemButtons.qml
            platform/win/AppTitleBar.qml
            platform/win/Main.qml
            web/WebProject.qml
            web/WebSheets.qml
            web/WebShell.qml
    )

    # the interface, a web page in webview2
    # sdk comes from the nuget cache if it's there, downloaded if not, runtime is part of windows 11, the installer gets it on 10 if it's missing
    set(WEBVIEW2_VERSION "1.0.4370.26")
    set(WEBVIEW2_SDK_DIR "$ENV{USERPROFILE}/.nuget/packages/microsoft.web.webview2/${WEBVIEW2_VERSION}" CACHE PATH "webview2 sdk")
    if (NOT EXISTS "${WEBVIEW2_SDK_DIR}/build/native/include/WebView2.h")
        include(FetchContent)
        FetchContent_Declare(webview2_sdk
            URL "https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/${WEBVIEW2_VERSION}"
            DOWNLOAD_NAME "webview2.zip"
        )
        FetchContent_MakeAvailable(webview2_sdk)
        set(WEBVIEW2_SDK_DIR "${webview2_sdk_SOURCE_DIR}" CACHE PATH "webview2 sdk" FORCE)
    endif()

    target_sources(appshell_qml PRIVATE
        web/appupdate.cpp
        web/appupdate.h
        web/webapi.cpp
        web/webapi.h
        web/webbridge.cpp
        web/webbridge.h
        web/webview.cpp
        web/webview.h
    )
    # windows.h macros don't mix w/ the rest
    set_source_files_properties(web/webview.cpp web/appupdate.cpp PROPERTIES SKIP_UNITY_BUILD_INCLUSION ON SKIP_PRECOMPILE_HEADERS ON)

    if (CMAKE_SIZEOF_VOID_P EQUAL 8 AND CMAKE_SYSTEM_PROCESSOR MATCHES "ARM64")
        set(WEBVIEW2_ARCH arm64)
    else()
        set(WEBVIEW2_ARCH x64)
    endif()
    target_include_directories(appshell_qml PRIVATE web "${WEBVIEW2_SDK_DIR}/build/native/include")
    target_link_libraries(appshell_qml PRIVATE
        "${WEBVIEW2_SDK_DIR}/build/native/${WEBVIEW2_ARCH}/WebView2LoaderStatic.lib" shlwapi version)

    if (MUSE_LOAD_QML_FROM_SOURCE)
        set_source_files_properties(web/webview.cpp PROPERTIES
            COMPILE_DEFINITIONS "MINAUDACITY_WEB_SOURCE_DIR=\"${CMAKE_CURRENT_LIST_DIR}/web/ui\"")
    endif()

    file(GLOB WEB_UI_FILES CONFIGURE_DEPENDS "${CMAKE_CURRENT_LIST_DIR}/web/ui/*")
    qt_add_resources(appshell_qml webui_resources PREFIX "/web" BASE "${CMAKE_CURRENT_LIST_DIR}/web/ui" FILES ${WEB_UI_FILES})
elseif(OS_IS_LIN OR OS_IS_FREEBSD)
    qt_target_qml_sources(appshell_qml
        QML_FILES
            platform/linux/Main.qml
            web/WebProject.qml
            web/WebSheets.qml
            web/WebShell.qml
    )

    target_sources(appshell_qml PRIVATE
        web/appupdate.cpp
        web/appupdate.h
        web/webapi.cpp
        web/webapi.h
        web/webbridge.cpp
        web/webbridge.h
        web/weblink.h
        web/webview.h
        web/webview_linux.cpp
    )
    set_source_files_properties(web/webview_linux.cpp web/appupdate.cpp PROPERTIES SKIP_UNITY_BUILD_INCLUSION ON SKIP_PRECOMPILE_HEADERS ON)

    find_package(Qt6 REQUIRED COMPONENTS WebEngineQuick WebEngineCore WebChannel WebChannelQuick WebEngineQuickPrivate)
    target_link_libraries(appshell_qml PUBLIC
        Qt6::WebEngineQuick
        Qt6::WebEngineCore
        Qt6::WebChannel
        Qt6::WebChannelQuick
        Qt6::WebEngineQuickPrivate
        xcb
    )

    if (MUSE_LOAD_QML_FROM_SOURCE)
        set_source_files_properties(web/webview_linux.cpp PROPERTIES
            COMPILE_DEFINITIONS "MINAUDACITY_WEB_SOURCE_DIR=\"${CMAKE_CURRENT_LIST_DIR}/web/ui\"")
    endif()

    file(GLOB WEB_UI_FILES CONFIGURE_DEPENDS "${CMAKE_CURRENT_LIST_DIR}/web/ui/*")
    qt_add_resources(appshell_qml webui_resources PREFIX "/web" BASE "${CMAKE_CURRENT_LIST_DIR}/web/ui" FILES ${WEB_UI_FILES})
else()
    message(FATAL_ERROR "Unsupported OS")
endif()

if (NOT OS_IS_MAC)
    target_sources(appshell_qml PRIVATE
        navigableappmenumodel.cpp
        navigableappmenumodel.h
    )

    # we use QKeyMapper to fix https://github.com/musescore/MuseScore/issues/10181
    find_package(Qt6 REQUIRED COMPONENTS GuiPrivate)
    target_link_libraries(appshell_qml PRIVATE Qt6::GuiPrivate)
endif(NOT OS_IS_MAC)

target_link_libraries(appshell_qml PRIVATE Qt::Widgets Qt::Network)

fixup_qml_module_dependencies(appshell_qml)

# Necessary for the auto-generated sources
target_include_directories(appshell_qml PRIVATE
    DevTools/Settings
    DevTools/Table
    FirstLaunchSetup
    PublishPage
)
