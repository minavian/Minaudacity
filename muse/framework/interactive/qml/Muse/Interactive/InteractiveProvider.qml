/*
 * SPDX-License-Identifier: GPL-3.0-only
 * MuseScore-CLA-applies
 *
 * MuseScore Studio
 * Music Composition & Notation
 *
 * Copyright (C) 2021 MuseScore Limited and others
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3 as
 * published by the Free Software Foundation.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */
import QtQuick
import QtQuick.Window

import Muse.Ui
import Muse.Interactive

Item {
    id: root

    property var topParent: null
    property var objects: ({})

    // lets the app show a dialog some other way, null means the usual window
    property var openElsewhere: function(uri, params) { return null }

    signal requestedDockPage(var uri, var params)

    anchors.fill: parent

    //! NOTE Need for debug
    // Rectangle {
    //     width: 100
    //     height: 100
    //     color: "#440000"
    // }

    function onPageOpened() {
        interactiveProviderModel.onOpen(ContainerType.PrimaryPage, {})
    }

    InteractiveProviderModel {
        id: interactiveProviderModel

        onOpenRequested: function(data) {
            var page = data.data()
            var uri = data.value("uri")

            console.log("try open uri: " + uri + ", page: " + JSON.stringify(page))
            if (!(page && (page.type === ContainerType.PrimaryPage || page.type === ContainerType.QmlDialog))) {
                data.setValue("ret", { errcode: 101 }) // ResolveFailed
                return;
            }

            if (page.type === ContainerType.PrimaryPage) {
                root.requestedDockPage(uri, page.params)
                data.setValue("ret", { errcode: 0 })
                return;
            }

            if (page.type === ContainerType.QmlDialog) {
                var dialogPath = page.module ? page.path : "qrc:/qml/" + page.path

                // a dialog opened from another window stays a window, or it would end up behind it
                var elsewhere = interactiveProviderModel.topWindow() === root.Window.window
                        ? root.openElsewhere(uri, page.params) : null

                var dialogObj = elsewhere ? root.track(elsewhere) : root.createDialog(page.module, dialogPath, page.params)
                data.setValue("ret", dialogObj.ret)

                if (dialogObj.ret.errcode > 0) {
                    return
                }

                data.setValue("objectId", dialogObj.object.objectId)

                dialogObj.object.show()
            }
        }

        onCloseRequested: function(objectId) {
            var obj = root.findObject(objectId)
            if (obj) {
                obj.hide()
            }
            root.objects[objectId] = undefined
        }

        onRaiseRequested: function(objectId) {
            var obj = root.findObject(objectId)
            if (obj) {
                obj.raise()
            }
        }
    }

    function createDialog(module, path, params) {
        var comp = module ? Qt.createComponent(module, path) : Qt.createComponent(path)
        if (comp.status !== Component.Ready) {
            console.error("Could not create component: " + path + ", err: " + comp.errorString())
            return { "ret": { "errcode": 102 } } // CreateFailed
        }

        //! NOTE: set the top-level window as a parent,
        // because we want to ensure correct interaction between nested dialogs
        // (when opening one dialog from another)
        return root.track(comp.createObject(interactiveProviderModel.topWindow(), params))
    }

    function track(obj) {
        obj.objectId = interactiveProviderModel.objectId(obj)
        root.objects[obj.objectId] = obj

        var ret = (obj.ret && obj.ret.errcode) ? obj.ret : {errcode: 0}

        if (ret.errcode > 0) {
            return { "ret": ret, "object" : obj }
        }

        obj.opened.connect(function() {
            var window = Boolean(obj.contentItem) ? obj.contentItem.Window.window : obj.Window.window
            interactiveProviderModel.onOpen(ContainerType.QmlDialog, obj.objectId, window)
        })

        obj.closed.connect(function() {
            interactiveProviderModel.onClose(obj.objectId, obj.ret ? obj.ret : {errcode: 0})
            obj.destroy()
        })

        return { "ret": ret, "object" : obj }
    }

    function findObject(objectId) {
        return root.objects[objectId]
    }
}
