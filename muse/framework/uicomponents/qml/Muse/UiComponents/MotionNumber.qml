/*
 * Audacity: A Digital Audio Editor
 */
import QtQuick

// shared number animation, starts quick and settles soft
NumberAnimation {
    duration: ui.theme.motionBase
    easing.type: Easing.BezierSpline
    easing.bezierCurve: [0.2, 0.8, 0.2, 1, 1, 1]
}
