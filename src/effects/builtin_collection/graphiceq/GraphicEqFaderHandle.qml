import QtQuick 2.15
import Muse.Ui

Rectangle {
    width: 16
    height: 32
    radius: width / 2
    color: ui.theme.fontPrimaryColor

    Rectangle {
        id: fingerGrip // That horizontal dent in the middle of the fader handle

        width: 6
        height: 2
        radius: 1
        color: ui.theme.backgroundPrimaryColor
        anchors.centerIn: parent
    }
}
