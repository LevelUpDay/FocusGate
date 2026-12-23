// FocusGate: faol oynani FocusGate ilovasiga aytadi (GNOME 45+)
import Gio from 'gi://Gio';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const IFACE = `<node><interface name="uz.focusgate.Window">
<method name="Get"><arg type="u" direction="out"/><arg type="s" direction="out"/><arg type="s" direction="out"/><arg type="s" direction="out"/></method>
<method name="Minimize"><arg type="s" direction="in"/></method>
<method name="Restore"><arg type="s" direction="in"/></method>
</interface></node>`;

class Service {
    constructor() {
        this._dbus = Gio.DBusExportedObject.wrapJSObject(IFACE, this);
        this._dbus.export(Gio.DBus.session, '/uz/focusgate/Window');
    }

    destroy() {
        this._dbus.unexport();
        this._dbus = null;
    }

    _find(id) {
        return global.get_window_actors().map(a => a.meta_window).find(w => w && String(w.get_id()) === id);
    }

    Get() {
        const w = global.display.focus_window;
        if (!w)
            return [0, '', '', ''];
        return [Math.max(0, w.get_pid()), w.get_wm_class() || '', w.get_title() || '', String(w.get_id())];
    }

    Minimize(id) {
        this._find(id)?.minimize();
    }

    Restore(id) {
        this._find(id)?.activate(global.get_current_time());
    }
}

export default class FocusGate extends Extension {
    enable() {
        this._service = new Service();
    }

    disable() {
        this._service?.destroy();
        this._service = null;
    }
}
