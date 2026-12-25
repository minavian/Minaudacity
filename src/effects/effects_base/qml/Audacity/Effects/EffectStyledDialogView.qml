/*
* Audacity: A Digital Audio Editor
*/
import QtQuick

import Muse.Ui 1.0
import Muse.UiComponents

// no title bar and no window buttons, the round one is pulled down to close it, like the big one of the app
StyledDialogView {
    id: root

    resizable: false
    frameless: true
    // the panels in it are windows of their own, w/o room around them they stick out of the round corners
    margins: 8

    required property int instanceId

    readonly property int barHeight: 48

    default property alias body: bodyItem.data

    signal pulledOff

    property NavigationPanel navigationPanel: NavigationPanel {
        name: root.title
        enabled: root.isOpened
        direction: NavigationPanel.Horizontal
        section: root.navigationSection
    }

    background.radius: 24

    Item {
        id: bar

        readonly property int away: 54
        property bool armed: false
        property real from: 0
        property real rest: 0
        property real pulled: 0
        property bool falls: false

        width: parent.width
        height: root.barHeight

        function put(value) {
            pulled = value
            if (root.window) {
                root.window.y = Math.round(rest + value)
            }
        }

        onArmedChanged: armed ? told.show() : told.hide()

        MouseArea {
            anchors.fill: parent

            onPressed: root.window.startSystemMove()
        }

        StyledTextLabel {
            anchors.left: parent.left
            anchors.leftMargin: 12
            anchors.right: told.left
            anchors.rightMargin: 12
            anchors.verticalCenter: parent.verticalCenter
            horizontalAlignment: Text.AlignLeft
            text: root.title
            font: Qt.font({
                "family": ui.theme.largeBodyFont.family,
                "pixelSize": 19,
                "weight": Font.Light
            })
        }

        Rectangle {
            id: told

            property real rise: 6

            function show() {
                opacity = 1
                rise = 0
            }

            function hide() {
                opacity = 0
                rise = 6
            }

            anchors.right: ball.left
            anchors.rightMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            width: word.implicitWidth + 26
            height: 30
            radius: 15
            color: ui.theme.fontPrimaryColor
            opacity: 0
            transform: Translate {
                y: told.rise
            }

            Behavior on opacity {
                NumberAnimation {
                    duration: ui.theme.motionBase
                }
            }
            Behavior on rise {
                NumberAnimation {
                    duration: ui.theme.motionBase
                    easing.type: Easing.OutCubic
                }
            }

            StyledTextLabel {
                id: word

                anchors.centerIn: parent
                text: qsTrc("global", "Close")
                color: ui.theme.backgroundPrimaryColor
            }
        }

        Rectangle {
            id: ball

            anchors.right: parent.right
            anchors.rightMargin: 4
            anchors.verticalCenter: parent.verticalCenter
            width: 36
            height: 36
            radius: 18
            color: bar.armed ? ui.theme.signalColor : Qt.alpha(ui.theme.fontPrimaryColor, hand.containsMouse || hand.pressed ? 0.12 : 0.07)

            Behavior on color {
                ColorAnimation {
                    duration: ui.theme.motionFast
                }
            }

            // three dots, they draw out to a cross once letting go closes it
            Repeater {
                model: 3

                Rectangle {
                    id: dot

                    required property int index
                    readonly property bool line: bar.armed && index !== 1

                    anchors.centerIn: parent
                    anchors.horizontalCenterOffset: bar.armed ? 0 : (index - 1) * 5
                    width: line ? 14 : 3
                    height: line ? 1.8 : 3
                    radius: height / 2
                    rotation: line ? (index === 0 ? 45 : -45) : 0
                    opacity: bar.armed && index === 1 ? 0 : 1
                    color: bar.armed ? "#161615" : ui.theme.fontPrimaryColor
                    antialiasing: true

                    Behavior on anchors.horizontalCenterOffset {
                        NumberAnimation {
                            duration: ui.theme.motionBase
                            easing.type: Easing.OutCubic
                        }
                    }
                    Behavior on width {
                        NumberAnimation {
                            duration: ui.theme.motionBase
                            easing.type: Easing.OutCubic
                        }
                    }
                    Behavior on rotation {
                        NumberAnimation {
                            duration: ui.theme.motionBase
                            easing.type: Easing.OutCubic
                        }
                    }
                }
            }

            MouseArea {
                id: hand

                anchors.fill: parent
                hoverEnabled: true
                preventStealing: true

                // the window goes along w/ the mouse, only the place on the screen says how far it is
                onPressed: mouse => {
                    back.stop()
                    bar.from = mapToGlobal(mouse.x, mouse.y).y - bar.pulled
                    if (bar.pulled === 0) {
                        bar.rest = root.window.y
                    }
                }
                onPositionChanged: mouse => {
                    if (!pressed || bar.falls) {
                        return
                    }
                    const far = mapToGlobal(mouse.x, mouse.y).y - bar.from
                    bar.put(far > 0 ? 150 * (1 - Math.exp(-far / 150)) : -9 * Math.tanh(-far / 70))
                    bar.armed = far > (bar.armed ? bar.away - 12 : bar.away)
                }
                onReleased: bar.armed ? bar.fall() : back.start()
                onCanceled: {
                    bar.armed = false
                    back.start()
                }
            }
        }

        function fall() {
            falls = true
            down.start()
        }

        // back up it swings into its place, let go below it falls out
        SpringAnimation {
            id: back

            target: bar
            property: "swing"
            from: bar.pulled
            to: 0
            spring: 4.2
            damping: 0.36
            epsilon: 0.2
        }

        property real swing: 0
        onSwingChanged: {
            if (back.running) {
                put(swing)
            }
        }

        ParallelAnimation {
            id: down

            NumberAnimation {
                target: bar
                property: "drop"
                from: bar.pulled
                to: bar.pulled + 190
                duration: ui.theme.motionBase
                easing.type: Easing.InQuad
            }
            NumberAnimation {
                target: root.window
                property: "opacity"
                to: 0
                duration: ui.theme.motionBase
                easing.type: Easing.InQuad
            }

            onFinished: root.pulledOff()
        }

        property real drop: 0
        onDropChanged: {
            if (falls) {
                put(drop)
            }
        }
    }

    Item {
        id: bodyItem

        anchors.fill: parent
        anchors.topMargin: root.barHeight
    }
}
