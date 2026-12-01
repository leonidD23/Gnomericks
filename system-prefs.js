#!/usr/bin/env gjs
import Gtk from 'gi://Gtk?version=4.0';
import Adw from 'gi://Adw?version=1';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import System from 'system';
import Gettext from 'gettext';
import {ACCENT_NAMES, ACCENT_SWATCH} from './palette.js';

Gettext.bindtextdomain('gnome-control-center-2.0', '/usr/share/locale');
const _ = (s) => Gettext.dgettext('gnome-control-center-2.0', s).replace(/_/g, '');
const IS_RU = GLib.get_language_names().some(l => l.toLowerCase().startsWith('ru'));
const T = (en, ru) => (IS_RU ? ru : en);

GLib.set_application_name(T('System Preferences', 'Системные настройки'));
GLib.set_prgname('org.gnome.Settings');
Adw.init();

const getSchema = (schemaId) => {
    try {
        const s = Gio.SettingsSchemaSource.get_default()?.lookup(schemaId, true);
        return s ? new Gio.Settings({settings_schema: s}) : null;
    } catch (_e) {
        return null;
    }
};

const ifaceSettings = getSchema('org.gnome.desktop.interface');
const bgSettings = getSchema('org.gnome.desktop.background');
const ssSettings = getSchema('org.gnome.desktop.screensaver');
const wmSettings = getSchema('org.gnome.desktop.wm.preferences');
const appSwSettings = getSchema('org.gnome.shell.app-switcher');
const privacySettings = getSchema('org.gnome.desktop.privacy');
const locSettings = getSchema('org.gnome.system.location');
const notifSettings = getSchema('org.gnome.desktop.notifications');
const searchSettings = getSchema('org.gnome.desktop.search-providers');
const powerSettings = getSchema('org.gnome.settings-daemon.plugins.power');
const kbSettings = getSchema('org.gnome.desktop.peripherals.keyboard');
const mouseSettings = getSchema('org.gnome.desktop.peripherals.mouse');
const touchpadSettings = getSchema('org.gnome.desktop.peripherals.touchpad');
const soundSettings = getSchema('org.gnome.desktop.sound');
const a11yIface = getSchema('org.gnome.desktop.a11y.interface');
const calSettings = getSchema('org.gnome.desktop.calendar');
const mutterSettings = getSchema('org.gnome.mutter');

const CATEGORIES = [
    [
        {id: 'background', label: _('Appearance'), icons: ['preferences-desktop-wallpaper', 'preferences-desktop-theme'], keywords: 'appearance background wallpaper dark light style внешний вид фон тема'},
        {id: 'multitasking', label: _('Multitasking'), icons: ['preferences-system-windows', 'window-new'], keywords: 'multitasking workspaces hot corners overview многозадачность рабочие столы углы'},
        {id: 'notifications', label: _('Notifications'), icons: ['preferences-desktop-notification', 'preferences-system-notifications', 'mail-unread'], keywords: 'notifications alerts banners dnd уведомления не беспокоить'},
        {id: 'search', label: _('Search'), icons: ['system-search', 'edit-find'], keywords: 'search indexing files поиск индексация'},
        {id: 'applications', label: _('Apps'), icons: ['system-software-install', 'preferences-desktop-apps', 'applications-other'], keywords: 'apps applications permissions default приложения по умолчанию'},
        {id: 'privacy', label: T('Privacy &\nSecurity', 'Конфиденциальность\nи безопасность'), icons: ['preferences-system-privacy', 'system-lock-screen'], keywords: 'privacy security lock screen location camera конфиденциальность безопасность блокировка'},
    ],
    [
        {id: 'display', label: _('Displays'), icons: ['preferences-desktop-display', 'video-display'], keywords: 'display monitor resolution scale refresh rate night light дисплеи монитор масштаб частота'},
        {id: 'color', label: _('Color'), icons: ['preferences-color', 'applications-graphics'], keywords: 'color profile calibration icc цвет профиль калибровка'},
        {id: 'sound', label: _('Sound'), icons: ['multimedia-volume-control', 'audio-card', 'audio-speakers'], keywords: 'sound audio volume output input microphone звук громкость микрофон'},
        {id: 'power', label: _('Power'), icons: ['gnome-power-manager', 'battery-full-charged', 'battery'], keywords: 'power battery energy suspend screen blank питание батарея режим'},
        {id: 'keyboard', label: _('Keyboard'), icons: ['input-keyboard', 'preferences-desktop-keyboard'], keywords: 'keyboard shortcuts input sources typing клавиатура раскладка комбинации'},
        {id: 'mouse', label: T('Mouse &\nTouchpad', 'Мышь и\nсенсорная панель'), icons: ['input-mouse', 'preferences-desktop-peripherals'], keywords: 'mouse touchpad trackpad scroll speed мышь тачпад прокрутка'},
    ],
    [
        {id: 'wifi', label: _('Wi-Fi'), icons: ['network-wireless', 'preferences-system-network'], keywords: 'wifi wireless wlan internet вайфай беспроводная'},
        {id: 'network', label: _('Network'), icons: ['preferences-system-network', 'network-wired'], keywords: 'network ethernet vpn proxy сеть проводная прокси'},
        {id: 'bluetooth', label: _('Bluetooth'), icons: ['bluetooth', 'preferences-bluetooth'], keywords: 'bluetooth wireless devices headphones блютуз устройства'},
        {id: 'wwan', label: T('Mobile\nNetwork', 'Мобильная\nсеть'), icons: ['network-cellular', 'phone'], keywords: 'wwan mobile cellular modem sim мобильная сеть модем'},
        {id: 'online-accounts', label: T('Online\nAccounts', 'Сетевые\nучётные записи'), icons: ['goa-panel', 'internet-mail', 'applications-internet'], keywords: 'online accounts google nextcloud mail calendar учетные записи почта'},
        {id: 'sharing', label: _('Sharing'), icons: ['preferences-system-sharing', 'folder-remote'], keywords: 'sharing media file device name общий доступ имя устройства'},
    ],
    [
        {id: 'printers', label: _('Printers'), icons: ['printer', 'scanner'], keywords: 'printers print queue принтеры печать'},
        {id: 'wacom', label: T('Wacom\nTablet', 'Планшет\nWacom'), icons: ['input-tablet', 'preferences-desktop-peripherals'], keywords: 'wacom tablet stylus pen планшет перо'},
        {id: 'wellbeing', label: T('Screen Time', 'Экранное время'), icons: ['preferences-system-time', 'appointment-soon'], keywords: 'wellbeing screen time limits breaks экранное время перерывы'},
        {id: 'universal-access', label: T('Accessibility', 'Специальные\nвозможности'), icons: ['preferences-desktop-accessibility'], keywords: 'accessibility zoom contrast cursor hearing специальные возможности масштаб курсор'},
        {id: 'system', label: _('System'), icons: ['preferences-system', 'dialog-information'], keywords: 'system region language date time users remote desktop ssh about система язык дата время пользователи о системе'},
    ],
];

const esc = (s) => GLib.markup_escape_text(s || '', -1);

const addSwitch = (grp, title, gs, key, subtitle = null, invert = false) => {
    const row = new Adw.SwitchRow({title: esc(title)});
    if (subtitle) row.set_subtitle(esc(subtitle));
    if (gs) {
        try {
            const flags = invert ? (Gio.SettingsBindFlags.DEFAULT | Gio.SettingsBindFlags.INVERT_BOOLEAN) : Gio.SettingsBindFlags.DEFAULT;
            gs.bind(key, row, 'active', flags);
        } catch (_e) {}
    }
    grp.add(row);
    return row;
};

const addRadioRows = (grp, options, isActiveFn, onSelectFn) => {
    let firstRadio = null;
    const radios = [];
    for (const opt of options) {
        const row = new Adw.ActionRow({title: esc(opt.title)});
        if (opt.subtitle) row.set_subtitle(esc(opt.subtitle));
        const cb = new Gtk.CheckButton({
            valign: Gtk.Align.CENTER,
            active: !!isActiveFn(opt.value),
        });
        if (firstRadio) cb.set_group(firstRadio);
        else firstRadio = cb;
        row.add_prefix(cb);
        row.set_activatable_widget(cb);
        cb.connect('toggled', () => {
            if (cb.get_active()) onSelectFn(opt.value);
        });
        grp.add(row);
        radios.push({cb, value: opt.value});
    }
    return radios;
};

const addSpinRow = (grp, title, gs, key, lower, upper, step, fallback) => {
    let val = fallback;
    if (gs) {
        try { val = gs.get_int(key); } catch (_e) {}
    }
    const adj = new Gtk.Adjustment({lower, upper, step_increment: step, value: val});
    const row = new Adw.SpinRow({title: esc(title), adjustment: adj, digits: 0});
    if (gs) {
        try { gs.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT); } catch (_e) {}
    }
    grp.add(row);
    return row;
};

const addSlider = (grp, title, gs, key, lower, upper, step, fallback) => {
    const row = new Adw.ActionRow({title: esc(title)});
    let val = fallback;
    if (gs) {
        try { val = Number.isInteger(step) ? gs.get_int(key) : gs.get_double(key); } catch (_e) {}
    }
    const adj = new Gtk.Adjustment({lower, upper, step_increment: step, value: val});
    adj.connect('value-changed', () => {
        if (!gs) return;
        try {
            if (Number.isInteger(step)) gs.set_int(key, Math.round(adj.get_value()));
            else gs.set_double(key, adj.get_value());
        } catch (_e) {}
    });
    const sc = new Gtk.Scale({
        orientation: Gtk.Orientation.HORIZONTAL,
        adjustment: adj,
        digits: Number.isInteger(step) ? 0 : 2,
        draw_value: true,
        value_pos: Gtk.PositionType.LEFT,
        width_request: 230,
        valign: Gtk.Align.CENTER,
    });
    row.add_suffix(sc);
    grp.add(row);
    return row;
};

const addGnomeFallback = (page, panelId) => {
    const g = new Adw.PreferencesGroup();
    const r = new Adw.ActionRow({title: esc(T('Full GNOME Panel', 'Полная панель GNOME'))});
    const b = new Gtk.Button({label: esc(T('Open in GNOME Settings…', 'Открыть в Настройках GNOME…')), valign: Gtk.Align.CENTER});
    b.connect('clicked', () => GLib.spawn_command_line_async(`gnome-control-center ${panelId}`));
    r.add_suffix(b);
    g.add(r);
    page.add(g);
};

const buildBuiltinPane = (id) => {
    const page = new Adw.PreferencesPage();
    if (id === 'background') {
        const g = new Adw.PreferencesGroup({title: esc(_('Style'))});
        page.add(g);
        const modeRow = new Adw.ActionRow({title: esc(_('Style'))});
        const box = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 6, valign: Gtk.Align.CENTER});
        for (const [lbl, val] of [[_('Default'), 'default'], [_('Dark'), 'prefer-dark']]) {
            const b = new Gtk.Button({label: lbl});
            b.connect('clicked', () => { try { ifaceSettings?.set_string('color-scheme', val); } catch (_e) {} });
            box.append(b);
        }
        modeRow.add_suffix(box);
        g.add(modeRow);

        const accGrp = new Adw.PreferencesGroup({title: esc(_('Accent Color'))});
        page.add(accGrp);
        const accRow = new Adw.ActionRow({title: esc(_('Accent Color'))});
        const accBox = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 6, valign: Gtk.Align.CENTER});
        for (const [name, hex] of Object.entries(ACCENT_SWATCH)) {
            const da = new Gtk.DrawingArea({content_width: 18, content_height: 18, halign: Gtk.Align.CENTER, valign: Gtk.Align.CENTER});
            const r = parseInt(hex.slice(1, 3), 16) / 255;
            const gr = parseInt(hex.slice(3, 5), 16) / 255;
            const bl = parseInt(hex.slice(5, 7), 16) / 255;
            da.set_draw_func((_a, cr) => {
                cr.arc(9, 9, 7.5, 0, Math.PI * 2);
                cr.setSourceRGBA(r, gr, bl, 1.0);
                cr.fillPreserve();
                cr.setLineWidth(1.0);
                cr.setSourceRGBA(0, 0, 0, 0.28);
                cr.stroke();
            });
            const sb = new Gtk.Button({child: da, tooltip_text: name, css_classes: ['flat']});
            sb.connect('clicked', () => { try { ifaceSettings?.set_string('accent-color', name); } catch (_e) {} });
            accBox.append(sb);
        }
        accRow.add_suffix(accBox);
        accGrp.add(accRow);

        const bgGrp = new Adw.PreferencesGroup({title: esc(_('Background'))});
        page.add(bgGrp);
        const pickRow = new Adw.ActionRow({title: esc(_('Add Picture…'))});
        const pickBtn = new Gtk.Button({label: esc(T('Choose File…', 'Выбрать файл…')), valign: Gtk.Align.CENTER});
        pickBtn.connect('clicked', () => {
            const dlg = new Gtk.FileDialog({title: _('Add Picture…')});
            dlg.open(null, null, (_d, res) => {
                try {
                    const uri = dlg.open_finish(res)?.get_uri();
                    if (uri && bgSettings) {
                        bgSettings.set_string('picture-uri', uri);
                        bgSettings.set_string('picture-uri-dark', uri);
                    }
                } catch (_e) {}
            });
        });
        pickRow.add_suffix(pickBtn);
        bgGrp.add(pickRow);
        addGnomeFallback(page, 'background');
        return page;
    }
    if (id === 'multitasking') {
        const g1 = new Adw.PreferencesGroup({title: esc(_('General'))});
        page.add(g1);
        addSwitch(g1, _('Hot Corner'), ifaceSettings, 'enable-hot-corners', _('Touch the top-left corner to open the Activities Overview'));
        addSwitch(g1, _('Active Screen Edges'), mutterSettings, 'edge-tiling', _('Drag windows against the top, left, and right screen edges to resize them'));

        const g2 = new Adw.PreferencesGroup({title: esc(_('Workspaces'))});
        page.add(g2);
        const isDyn = mutterSettings ? mutterSettings.get_boolean('dynamic-workspaces') : true;
        const radios = addRadioRows(
            g2,
            [
                {value: true, title: _('Dynamic Workspaces'), subtitle: _('Automatically removes empty workspaces')},
                {value: false, title: _('Fixed Number of Workspaces'), subtitle: _('Specify a number of permanent workspaces')},
            ],
            (v) => v === isDyn,
            (v) => { try { mutterSettings?.set_boolean('dynamic-workspaces', v); } catch (_e) {} }
        );
        const spinRow = addSpinRow(g2, _('Number of Workspaces'), wmSettings, 'num-workspaces', 1, 36, 1, 4);
        spinRow.set_sensitive(!isDyn);
        radios[1].cb.connect('toggled', () => spinRow.set_sensitive(radios[1].cb.get_active()));

        const g3 = new Adw.PreferencesGroup({title: esc(_('Multi-Monitor'))});
        page.add(g3);
        const onPrim = mutterSettings ? mutterSettings.get_boolean('workspaces-only-on-primary') : true;
        addRadioRows(
            g3,
            [
                {value: true, title: _('Workspaces on primary display only')},
                {value: false, title: _('Workspaces on all displays')},
            ],
            (v) => v === onPrim,
            (v) => { try { mutterSettings?.set_boolean('workspaces-only-on-primary', v); } catch (_e) {} }
        );

        const g4 = new Adw.PreferencesGroup({title: esc(_('App Switching'))});
        page.add(g4);
        const curOnly = appSwSettings ? appSwSettings.get_boolean('current-workspace-only') : false;
        addRadioRows(
            g4,
            [
                {value: false, title: _('Include apps from all workspaces')},
                {value: true, title: _('Include apps from the current workspace only')},
            ],
            (v) => v === curOnly,
            (v) => { try { appSwSettings?.set_boolean('current-workspace-only', v); } catch (_e) {} }
        );
        return page;
    }
    if (id === 'notifications') {
        const g = new Adw.PreferencesGroup();
        page.add(g);
        addSwitch(g, _('Do Not Disturb'), notifSettings, 'show-banners', null, true);
        addSwitch(g, _('Lock Screen Notifications'), notifSettings, 'show-in-lock-screen');
        addGnomeFallback(page, 'notifications');
        return page;
    }
    if (id === 'search') {
        const g = new Adw.PreferencesGroup();
        page.add(g);
        addSwitch(g, T('Search Results', 'Результаты поиска'), searchSettings, 'disable-external', null, true);
        addGnomeFallback(page, 'search');
        return page;
    }
    if (id === 'applications') {
        const g = new Adw.PreferencesGroup({title: esc(_('Default Apps'))});
        page.add(g);
        addGnomeFallback(page, 'applications');
        return page;
    }
    if (id === 'privacy') {
        const g1 = new Adw.PreferencesGroup({title: esc(_('Screen Lock'))});
        page.add(g1);
        addSwitch(g1, _('Automatic Screen Lock'), ssSettings, 'lock-enabled', _('Locks the screen after it blanks'));
        addSlider(g1, _('Automatic Screen Lock Delay'), ssSettings, 'lock-delay', 0, 3600, 30, 0);
        addSwitch(g1, _('Lock Screen Notifications'), notifSettings, 'show-in-lock-screen');
        addSwitch(g1, _('Forbid New USB Devices'), privacySettings, 'usb-protection', _('Prevent new USB devices from interacting with the system when the screen is locked'));

        const g2 = new Adw.PreferencesGroup({title: esc(_('Location'))});
        page.add(g2);
        addSwitch(g2, _('Automatic Device Location'), locSettings, 'enabled');

        const g3 = new Adw.PreferencesGroup({title: esc(_('File History &amp; Trash'))});
        page.add(g3);
        addSwitch(g3, _('File History'), privacySettings, 'remember-recent-files');
        addSwitch(g3, _('Automatically Delete Trash Content'), privacySettings, 'remove-old-trash-files');
        addSwitch(g3, _('Automatically Delete Temporary Files'), privacySettings, 'remove-old-temp-files');
        return page;
    }
    if (id === 'display') {
        const g = new Adw.PreferencesGroup({title: esc(_('Night Light'))});
        page.add(g);
        const nl = getSchema('org.gnome.settings-daemon.plugins.color');
        addSwitch(g, _('Night Light'), nl, 'night-light-enabled');
        addSlider(g, _('Color Temperature'), nl, 'night-light-temperature', 1700, 6500, 100, 3700);
        addGnomeFallback(page, 'display');
        return page;
    }
    if (id === 'color') {
        const g = new Adw.PreferencesGroup({title: esc(_('Color'))});
        page.add(g);
        addGnomeFallback(page, 'color');
        return page;
    }
    if (id === 'sound') {
        const g = new Adw.PreferencesGroup({title: esc(_('Output'))});
        page.add(g);
        const volRow = new Adw.ActionRow({title: esc(_('Output Volume'))});
        const adj = new Gtk.Adjustment({lower: 0, upper: 100, step_increment: 2, value: 65});
        adj.connect('value-changed', () => GLib.spawn_command_line_async(`pactl set-sink-volume @DEFAULT_SINK@ ${Math.round(adj.get_value())}%`));
        volRow.add_suffix(new Gtk.Scale({orientation: Gtk.Orientation.HORIZONTAL, adjustment: adj, digits: 0, draw_value: true, value_pos: Gtk.PositionType.LEFT, width_request: 230, valign: Gtk.Align.CENTER}));
        g.add(volRow);
        const muteRow = new Adw.ActionRow({title: esc(T('Mute', 'Выключить звук'))});
        const muteBtn = new Gtk.Button({label: esc(T('Toggle Mute', 'Вкл / Выкл звук')), valign: Gtk.Align.CENTER});
        muteBtn.connect('clicked', () => GLib.spawn_command_line_async('pactl set-sink-mute @DEFAULT_SINK@ toggle'));
        muteRow.add_suffix(muteBtn);
        g.add(muteRow);

        const g2 = new Adw.PreferencesGroup({title: esc(_('Sounds'))});
        page.add(g2);
        addSwitch(g2, T('Alert Sound', 'Звуковые сигналы'), soundSettings, 'event-sounds');
        addGnomeFallback(page, 'sound');
        return page;
    }
    if (id === 'power') {
        const g1 = new Adw.PreferencesGroup({title: esc(_('Power Mode'))});
        page.add(g1);
        const profRow = new Adw.ActionRow({title: esc(_('Power Mode'))});
        const pBox = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 6, valign: Gtk.Align.CENTER});
        for (const [lbl, prof] of [[_('Power Saver'), 'power-saver'], [_('Balanced'), 'balanced'], [_('Performance'), 'performance']]) {
            const b = new Gtk.Button({label: lbl});
            b.connect('clicked', () => GLib.spawn_command_line_async(`powerprofilesctl set ${prof}`));
            pBox.append(b);
        }
        profRow.add_suffix(pBox);
        g1.add(profRow);

        const g2 = new Adw.PreferencesGroup({title: esc(_('General'))});
        page.add(g2);
        addSwitch(g2, _('Show Battery Percentage'), ifaceSettings, 'show-battery-percentage', _('Show exact charge level in the top bar'));
        addSwitch(g2, _('Dim Screen'), powerSettings, 'idle-dim', _('Reduce screen brightness when the device is inactive'));
        addSwitch(g2, _('Automatic Power Saver'), powerSettings, 'power-saver-profile-on-low-battery', _('Turn on power saver mode when battery power is low'));
        addGnomeFallback(page, 'power');
        return page;
    }
    if (id === 'keyboard') {
        const g1 = new Adw.PreferencesGroup({title: esc(_('Input Source Switching'))});
        page.add(g1);
        const perWin = getSchema('org.gnome.desktop.input-sources')?.get_boolean('per-window') ?? false;
        addRadioRows(
            g1,
            [
                {value: false, title: _('Use the same source for all windows')},
                {value: true, title: _('Switch input sources individually for each window')},
            ],
            (v) => v === perWin,
            (v) => { try { getSchema('org.gnome.desktop.input-sources')?.set_boolean('per-window', v); } catch (_e) {} }
        );
        const g2 = new Adw.PreferencesGroup({title: esc(_('Typing'))});
        page.add(g2);
        addSwitch(g2, _('Repeat Keys'), kbSettings, 'repeat');
        addSlider(g2, _('Delay'), kbSettings, 'delay', 100, 1500, 50, 500);
        addSlider(g2, _('Speed'), kbSettings, 'repeat-interval', 15, 200, 5, 30);
        addGnomeFallback(page, 'keyboard');
        return page;
    }
    if (id === 'mouse') {
        const g0 = new Adw.PreferencesGroup({title: esc(_('General'))});
        page.add(g0);
        const primRow = new Adw.ActionRow({title: esc(_('Primary Button')), subtitle: esc(_('Order of physical buttons on mice and touchpads'))});
        const pbBox = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 6, valign: Gtk.Align.CENTER});
        const bLeft = new Gtk.Button({label: esc(_('Left'))});
        const bRight = new Gtk.Button({label: esc(_('Right'))});
        bLeft.connect('clicked', () => { try { mouseSettings?.set_boolean('left-handed', false); } catch (_e) {} });
        bRight.connect('clicked', () => { try { mouseSettings?.set_boolean('left-handed', true); } catch (_e) {} });
        pbBox.append(bLeft); pbBox.append(bRight);
        primRow.add_suffix(pbBox);
        g0.add(primRow);

        const g1 = new Adw.PreferencesGroup({title: esc(_('Mouse'))});
        page.add(g1);
        addSlider(g1, _('Pointer Speed'), mouseSettings, 'speed', -1.0, 1.0, 0.05, 0.0);
        const accRow = new Adw.SwitchRow({title: esc(_('Mouse Acceleration')), subtitle: esc(_('Recommended for most users and applications'))});
        if (mouseSettings) {
            accRow.set_active((mouseSettings.get_string('accel-profile') || 'default') !== 'flat');
            accRow.connect('notify::active', () => mouseSettings.set_string('accel-profile', accRow.get_active() ? 'default' : 'flat'));
        }
        g1.add(accRow);
        addSwitch(g1, _('Natural Scrolling'), mouseSettings, 'natural-scroll');

        const g2 = new Adw.PreferencesGroup({title: esc(_('Touchpad'))});
        page.add(g2);
        addSwitch(g2, _('Disable Touchpad While Typing'), touchpadSettings, 'disable-while-typing');
        addSlider(g2, _('Pointer Speed'), touchpadSettings, 'speed', -1.0, 1.0, 0.05, 0.0);
        addSwitch(g2, _('Tap to Click'), touchpadSettings, 'tap-to-click', _('Quickly touch the touchpad to click'));
        addSwitch(g2, _('Natural Scrolling'), touchpadSettings, 'natural-scroll');
        addSwitch(g2, _('Two-Finger Scrolling'), touchpadSettings, 'two-finger-scrolling-enabled');
        return page;
    }
    if (id === 'privacy') {
        const g1 = new Adw.PreferencesGroup({title: esc(_('Screen Lock'))});
        page.add(g1);
        addSwitch(g1, _('Automatic Screen Lock'), ssSettings, 'lock-enabled', _('Locks the screen after it blanks'));
        addSlider(g1, _('Automatic Screen Lock Delay'), ssSettings, 'lock-delay', 0, 3600, 30, 0);
        addSwitch(g1, _('Lock Screen Notifications'), notifSettings, 'show-in-lock-screen');
        addSwitch(g1, _('Forbid New USB Devices'), privacySettings, 'usb-protection', _('Prevent new USB devices from interacting with the system when the screen is locked'));

        const g2 = new Adw.PreferencesGroup({title: esc(_('Location'))});
        page.add(g2);
        addSwitch(g2, _('Automatic Device Location'), locSettings, 'enabled');

        const g3 = new Adw.PreferencesGroup({title: esc(_('File History &amp; Trash'))});
        page.add(g3);
        addSwitch(g3, _('File History'), privacySettings, 'remember-recent-files');
        addSwitch(g3, _('Automatically Delete Trash Content'), privacySettings, 'remove-old-trash-files');
        addSwitch(g3, _('Automatically Delete Temporary Files'), privacySettings, 'remove-old-temp-files');
        return page;
    }
    if (id === 'display') {
        const g = new Adw.PreferencesGroup({title: esc(_('Night Light'))});
        page.add(g);
        const nl = getSchema('org.gnome.settings-daemon.plugins.color');
        addSwitch(g, _('Night Light'), nl, 'night-light-enabled');
        addSlider(g, _('Color Temperature'), nl, 'night-light-temperature', 1700, 6500, 100, 3700);
        addGnomeFallback(page, 'display');
        return page;
    }
    if (id === 'color') {
        const g = new Adw.PreferencesGroup({title: esc(_('Color'))});
        page.add(g);
        addGnomeFallback(page, 'color');
        return page;
    }
    if (id === 'sound') {
        const g = new Adw.PreferencesGroup({title: esc(_('Output'))});
        page.add(g);
        const volRow = new Adw.ActionRow({title: esc(_('Output Volume'))});
        const adj = new Gtk.Adjustment({lower: 0, upper: 100, step_increment: 2, value: 65});
        adj.connect('value-changed', () => GLib.spawn_command_line_async(`pactl set-sink-volume @DEFAULT_SINK@ ${Math.round(adj.get_value())}%`));
        volRow.add_suffix(new Gtk.Scale({orientation: Gtk.Orientation.HORIZONTAL, adjustment: adj, digits: 0, draw_value: true, value_pos: Gtk.PositionType.LEFT, width_request: 230, valign: Gtk.Align.CENTER}));
        g.add(volRow);
        const muteRow = new Adw.ActionRow({title: esc(T('Mute', 'Выключить звук'))});
        const muteBtn = new Gtk.Button({label: esc(T('Toggle Mute', 'Вкл / Выкл звук')), valign: Gtk.Align.CENTER});
        muteBtn.connect('clicked', () => GLib.spawn_command_line_async('pactl set-sink-mute @DEFAULT_SINK@ toggle'));
        muteRow.add_suffix(muteBtn);
        g.add(muteRow);

        const g2 = new Adw.PreferencesGroup({title: esc(_('Sounds'))});
        page.add(g2);
        addSwitch(g2, T('Alert Sound', 'Звуковые сигналы'), soundSettings, 'event-sounds');
        addGnomeFallback(page, 'sound');
        return page;
    }
    if (id === 'power') {
        const g1 = new Adw.PreferencesGroup({title: esc(_('Power Mode'))});
        page.add(g1);
        const profRow = new Adw.ActionRow({title: esc(_('Power Mode'))});
        const pBox = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 6, valign: Gtk.Align.CENTER});
        for (const [lbl, prof] of [[_('Power Saver'), 'power-saver'], [_('Balanced'), 'balanced'], [_('Performance'), 'performance']]) {
            const b = new Gtk.Button({label: lbl});
            b.connect('clicked', () => GLib.spawn_command_line_async(`powerprofilesctl set ${prof}`));
            pBox.append(b);
        }
        profRow.add_suffix(pBox);
        g1.add(profRow);

        const g2 = new Adw.PreferencesGroup({title: esc(_('General'))});
        page.add(g2);
        addSwitch(g2, _('Show Battery Percentage'), ifaceSettings, 'show-battery-percentage', _('Show exact charge level in the top bar'));
        addSwitch(g2, _('Dim Screen'), powerSettings, 'idle-dim', _('Reduce screen brightness when the device is inactive'));
        addSwitch(g2, _('Automatic Power Saver'), powerSettings, 'power-saver-profile-on-low-battery', _('Turn on power saver mode when battery power is low'));
        addGnomeFallback(page, 'power');
        return page;
    }
    if (id === 'keyboard') {
        const g1 = new Adw.PreferencesGroup({title: esc(_('Input Source Switching'))});
        page.add(g1);
        const perWin = getSchema('org.gnome.desktop.input-sources')?.get_boolean('per-window') ?? false;
        addRadioRows(
            g1,
            [
                {value: false, title: _('Use the same source for all windows')},
                {value: true, title: _('Switch input sources individually for each window')},
            ],
            (v) => v === perWin,
            (v) => { try { getSchema('org.gnome.desktop.input-sources')?.set_boolean('per-window', v); } catch (_e) {} }
        );
        const g2 = new Adw.PreferencesGroup({title: esc(_('Typing'))});
        page.add(g2);
        addSwitch(g2, _('Repeat Keys'), kbSettings, 'repeat');
        addSlider(g2, _('Delay'), kbSettings, 'delay', 100, 1500, 50, 500);
        addSlider(g2, _('Speed'), kbSettings, 'repeat-interval', 15, 200, 5, 30);
        addGnomeFallback(page, 'keyboard');
        return page;
    }
    if (id === 'mouse') {
        const g0 = new Adw.PreferencesGroup({title: esc(_('General'))});
        page.add(g0);
        const primRow = new Adw.ActionRow({title: esc(_('Primary Button')), subtitle: esc(_('Order of physical buttons on mice and touchpads'))});
        const pbBox = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 6, valign: Gtk.Align.CENTER});
        const bLeft = new Gtk.Button({label: esc(_('Left'))});
        const bRight = new Gtk.Button({label: esc(_('Right'))});
        bLeft.connect('clicked', () => { try { mouseSettings?.set_boolean('left-handed', false); } catch (_e) {} });
        bRight.connect('clicked', () => { try { mouseSettings?.set_boolean('left-handed', true); } catch (_e) {} });
        pbBox.append(bLeft); pbBox.append(bRight);
        primRow.add_suffix(pbBox);
        g0.add(primRow);

        const g1 = new Adw.PreferencesGroup({title: esc(_('Mouse'))});
        page.add(g1);
        addSlider(g1, _('Pointer Speed'), mouseSettings, 'speed', -1.0, 1.0, 0.05, 0.0);
        const accRow = new Adw.SwitchRow({title: esc(_('Mouse Acceleration')), subtitle: esc(_('Recommended for most users and applications'))});
        if (mouseSettings) {
            accRow.set_active((mouseSettings.get_string('accel-profile') || 'default') !== 'flat');
            accRow.connect('notify::active', () => mouseSettings.set_string('accel-profile', accRow.get_active() ? 'default' : 'flat'));
        }
        g1.add(accRow);
        addSwitch(g1, _('Natural Scrolling'), mouseSettings, 'natural-scroll');

        const g2 = new Adw.PreferencesGroup({title: esc(_('Touchpad'))});
        page.add(g2);
        addSwitch(g2, _('Disable Touchpad While Typing'), touchpadSettings, 'disable-while-typing');
        addSlider(g2, _('Pointer Speed'), touchpadSettings, 'speed', -1.0, 1.0, 0.05, 0.0);
        addSwitch(g2, _('Tap to Click'), touchpadSettings, 'tap-to-click', _('Quickly touch the touchpad to click'));
        addSwitch(g2, _('Natural Scrolling'), touchpadSettings, 'natural-scroll');
        addSwitch(g2, _('Two-Finger Scrolling'), touchpadSettings, 'two-finger-scrolling-enabled');
        return page;
    }
    if (id === 'wifi') {
        const g = new Adw.PreferencesGroup({title: esc(_('Wi-Fi'))});
        page.add(g);
        const r = new Adw.ActionRow({title: esc(_('Wi-Fi'))});
        const b = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 6, valign: Gtk.Align.CENTER});
        const onB = new Gtk.Button({label: esc(T('Turn On', 'Включить'))});
        const offB = new Gtk.Button({label: esc(T('Turn Off', 'Выключить'))});
        onB.connect('clicked', () => GLib.spawn_command_line_async('nmcli radio wifi on'));
        offB.connect('clicked', () => GLib.spawn_command_line_async('nmcli radio wifi off'));
        b.append(onB); b.append(offB);
        r.add_suffix(b);
        g.add(r);
        addGnomeFallback(page, 'wifi');
        return page;
    }
    if (id === 'network') {
        const g = new Adw.PreferencesGroup({title: esc(_('Network'))});
        page.add(g);
        addGnomeFallback(page, 'network');
        return page;
    }
    if (id === 'bluetooth') {
        const g = new Adw.PreferencesGroup({title: esc(_('Bluetooth'))});
        page.add(g);
        const r = new Adw.ActionRow({title: esc(_('Bluetooth'))});
        const b = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 6, valign: Gtk.Align.CENTER});
        const onB = new Gtk.Button({label: esc(T('Turn On', 'Включить'))});
        const offB = new Gtk.Button({label: esc(T('Turn Off', 'Выключить'))});
        onB.connect('clicked', () => GLib.spawn_command_line_async('bluetoothctl power on'));
        offB.connect('clicked', () => GLib.spawn_command_line_async('bluetoothctl power off'));
        b.append(onB); b.append(offB);
        r.add_suffix(b);
        g.add(r);
        addGnomeFallback(page, 'bluetooth');
        return page;
    }
    if (id === 'wwan' || id === 'online-accounts' || id === 'sharing' || id === 'printers' || id === 'wacom' || id === 'wellbeing') {
        const g = new Adw.PreferencesGroup({title: esc(T('Section Settings', 'Параметры раздела'))});
        page.add(g);
        addGnomeFallback(page, id);
        return page;
    }
    if (id === 'universal-access') {
        const g = new Adw.PreferencesGroup({title: esc(_('Accessibility'))});
        page.add(g);
        addSwitch(g, _('Always Show Accessibility Menu'), getSchema('org.gnome.desktop.a11y'), 'always-show-universal-access-status', _('Display the accessibility menu in the top bar'));
        addSwitch(g, T('High Contrast', 'Высокая контрастность'), a11yIface, 'high-contrast');
        addSlider(g, T('Cursor Size', 'Размер курсора'), ifaceSettings, 'cursor-size', 16, 64, 4, 24);
        addSwitch(g, T('Enable Animations', 'Включить анимацию'), ifaceSettings, 'enable-animations');
        addGnomeFallback(page, 'universal-access');
        return page;
    }
    if (id === 'system') {
        const g1 = new Adw.PreferencesGroup({title: esc(_('Date &amp; Time'))});
        page.add(g1);
        const fmtRow = new Adw.ActionRow({title: esc(_('Time Format'))});
        const fBox = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 6, valign: Gtk.Align.CENTER});
        const b24 = new Gtk.Button({label: esc(_('24-hour'))});
        const b12 = new Gtk.Button({label: esc(_('AM / PM'))});
        b24.connect('clicked', () => { try { ifaceSettings?.set_string('clock-format', '24h'); } catch (_e) {} });
        b12.connect('clicked', () => { try { ifaceSettings?.set_string('clock-format', '12h'); } catch (_e) {} });
        fBox.append(b24); fBox.append(b12);
        fmtRow.add_suffix(fBox);
        g1.add(fmtRow);

        const g2 = new Adw.PreferencesGroup({title: esc(_('Clock &amp; Calendar'))});
        page.add(g2);
        addSwitch(g2, _('Week Day'), ifaceSettings, 'clock-show-weekday');
        addSwitch(g2, _('Date'), ifaceSettings, 'clock-show-date');
        addSwitch(g2, _('Seconds'), ifaceSettings, 'clock-show-seconds');
        addSwitch(g2, _('Week Numbers'), calSettings, 'show-weekdate', _('Shown in the dropdown calendar'));
        addGnomeFallback(page, 'system');
        return page;
    }
    return null;
};

const EXT_DIR = GLib.path_get_dirname(import.meta.url.replace('file://', ''));
(() => {
    const jsonPath = GLib.build_filenamev([EXT_DIR, 'panels-data.json']);
    const pyScript = GLib.build_filenamev([EXT_DIR, 'sync-system-prefs.py']);
    let curMtime = 0;
    try {
        const info = Gio.File.new_for_path('/usr/bin/gnome-control-center').query_info('time::modified', Gio.FileQueryInfoFlags.NONE, null);
        curMtime = info.get_attribute_uint64('time::modified');
    } catch (_e) {}
    let data = null;
    try {
        const [ok, bytes] = GLib.file_get_contents(jsonPath);
        if (ok) data = JSON.parse(new TextDecoder().decode(bytes));
    } catch (_e) {}
    if (!data || (curMtime && data.gcc_mtime !== curMtime)) {
        try {
            GLib.spawn_command_line_sync(`python3 ${pyScript}`);
            const [ok2, bytes2] = GLib.file_get_contents(jsonPath);
            if (ok2) data = JSON.parse(new TextDecoder().decode(bytes2));
        } catch (_e) {}
    }
    if (data && Array.isArray(data.panels)) {
        const known = new Set(CATEGORIES.flat().map(x => x.id));
        for (const pid of data.panels) {
            if (!known.has(pid)) {
                CATEGORIES[CATEGORIES.length - 1].push({
                    id: pid,
                    label: _(pid.charAt(0).toUpperCase() + pid.slice(1)),
                    icons: ['preferences-system', 'applications-other'],
                    keywords: pid,
                });
            }
        }
    }
})();

const app = new Adw.Application({application_id: 'org.gnome.Settings', flags: Gio.ApplicationFlags.NON_UNIQUE});

app.connect('activate', () => {
    const winTitle = T('System Preferences', 'Системные настройки');
    const win = new Adw.ApplicationWindow({
        application: app,
        title: winTitle,
        default_width: 760,
        default_height: 580,
        resizable: false,
    });

    const css = new Gtk.CssProvider();
    css.load_from_data(
        '.osx-pref-band-even { background-color: alpha(currentColor, 0.035); border-bottom: 1px solid alpha(currentColor, 0.10); } ' +
        '.osx-pref-band-odd { background-color: transparent; border-bottom: 1px solid alpha(currentColor, 0.10); } ' +
        'button.osx-pref-item { background: none; border: none; box-shadow: none; padding: 10px 6px; border-radius: 9px; transition: opacity 180ms ease, background-color 140ms ease; } ' +
        'button.osx-pref-item:hover { background-color: alpha(currentColor, 0.07); } ' +
        'button.osx-pref-item.dimmed { opacity: 0.22; } ' +
        'button.osx-pref-item.matched { background-color: alpha(@accent_bg_color, 0.16); } ' +
        'label.osx-pref-lbl { font-size: 13px; line-height: 1.2; } ' +
        '.osx-nav-grp > button { min-width: 28px; min-height: 24px; padding: 0 7px; } ' +
        'button.osx-showall { min-height: 24px; padding: 2px 12px; font-weight: 600; font-size: 13px; }',
        -1
    );
    Gtk.StyleContext.add_provider_for_display(win.get_display(), css, Gtk.STYLE_PROVIDER_PRIORITY_USER + 3);

    const syncTheme = () => {
        const sm = Adw.StyleManager.get_default();
        let cs = 'default';
        let ak = 'blue';
        try { cs = ifaceSettings?.get_string('color-scheme') || 'default'; } catch (_e) {}
        try { ak = ifaceSettings?.get_string('accent-color') || 'blue'; } catch (_e) {}
        if (cs === 'prefer-dark') sm.set_color_scheme(Adw.ColorScheme.FORCE_DARK);
        else sm.set_color_scheme(Adw.ColorScheme.DEFAULT);
        for (const k of ACCENT_NAMES) win.remove_css_class(`gnomericks-acc-${k}`);
        win.add_css_class(`gnomericks-acc-${ak}`);
    };
    syncTheme();
    try { ifaceSettings?.connect('changed::color-scheme', syncTheme); } catch (_e) {}
    try { ifaceSettings?.connect('changed::accent-color', syncTheme); } catch (_e) {}

    const tv = new Adw.ToolbarView();
    const hb = new Adw.HeaderBar();
    const titleWidget = new Adw.WindowTitle({title: winTitle});
    hb.set_title_widget(titleWidget);

    const navBox = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, css_classes: ['linked', 'osx-nav-grp']});
    const backBtn = new Gtk.Button({icon_name: 'go-previous-symbolic', sensitive: false, tooltip_text: T('Back', 'Назад')});
    const fwdBtn = new Gtk.Button({icon_name: 'go-next-symbolic', sensitive: false, tooltip_text: T('Forward', 'Вперёд')});
    navBox.append(backBtn);
    navBox.append(fwdBtn);

    const showAllBtn = new Gtk.Button({label: T('Show All', 'Показать все'), sensitive: false, css_classes: ['osx-showall']});
    const leftControls = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 8, valign: Gtk.Align.CENTER});
    leftControls.append(navBox);
    leftControls.append(showAllBtn);
    hb.pack_start(leftControls);

    const searchEntry = new Gtk.SearchEntry({placeholder_text: T('Search', 'Поиск'), width_chars: 18, valign: Gtk.Align.CENTER});
    hb.pack_end(searchEntry);
    tv.add_top_bar(hb);

    const stack = new Gtk.Stack({
        transition_type: Gtk.StackTransitionType.CROSSFADE,
        transition_duration: 180,
    });

    const gridBox = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 0, vexpand: true});
    const allItems = [];
    const builtPanes = new Set();
    const history = ['all'];
    let histIdx = 0;

    const syncNav = () => {
        const cur = history[histIdx];
        backBtn.set_sensitive(histIdx > 0);
        fwdBtn.set_sensitive(histIdx < history.length - 1);
        showAllBtn.set_sensitive(cur !== 'all');
        searchEntry.set_visible(cur === 'all');
    };

    const showPane = (name, title, pushHist = true) => {
        titleWidget.set_title(title);
        stack.set_visible_child_name(name);
        if (pushHist) {
            history.splice(histIdx + 1);
            history.push(name);
            histIdx = history.length - 1;
        }
        syncNav();
    };

    const openPanel = (item) => {
        const cleanTitle = item.label.replace('\n', ' ');
        if (!builtPanes.has(item.id)) {
            const pane = buildBuiltinPane(item.id);
            if (pane) {
                stack.add_named(pane, item.id);
                builtPanes.add(item.id);
            }
        }
        if (builtPanes.has(item.id)) {
            showPane(item.id, cleanTitle, true);
            return;
        }
        GLib.spawn_command_line_async(`gnome-control-center ${item.id}`);
    };

    const iconTheme = Gtk.IconTheme.get_for_display(win.get_display());
    CATEGORIES.forEach((band, bandIdx) => {
        const bandBox = new Gtk.Box({
            orientation: Gtk.Orientation.HORIZONTAL,
            spacing: 4,
            hexpand: true,
            vexpand: true,
            valign: Gtk.Align.FILL,
            css_classes: [bandIdx % 2 === 0 ? 'osx-pref-band-even' : 'osx-pref-band-odd'],
        });
        const rowInner = new Gtk.Box({
            orientation: Gtk.Orientation.HORIZONTAL,
            spacing: 10,
            margin_start: 22,
            margin_end: 22,
            margin_top: 8,
            margin_bottom: 8,
            valign: Gtk.Align.CENTER,
        });
        for (const item of band) {
            const vbox = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 6, halign: Gtk.Align.CENTER, valign: Gtk.Align.START});
            const pickedIcon = (item.icons || []).find(n => iconTheme.has_icon(n)) || (item.icons && item.icons) || 'application-x-executable';
            const img = new Gtk.Image({icon_name: pickedIcon, pixel_size: 56, halign: Gtk.Align.CENTER});
            const lbl = new Gtk.Label({label: item.label, justify: Gtk.Justification.CENTER, wrap: false, css_classes: ['osx-pref-lbl'], halign: Gtk.Align.CENTER});
            vbox.append(img);
            vbox.append(lbl);
            const btn = new Gtk.Button({child: vbox, width_request: 108, valign: Gtk.Align.START, css_classes: ['flat', 'osx-pref-item']});
            btn.connect('clicked', () => openPanel(item));
            allItems.push({btn, item});
            rowInner.append(btn);
        }
        bandBox.append(rowInner);
        gridBox.append(bandBox);
    });

    stack.add_named(gridBox, 'all');

    showAllBtn.connect('clicked', () => showPane('all', winTitle, true));
    backBtn.connect('clicked', () => {
        if (histIdx > 0) {
            histIdx--;
            const target = history[histIdx];
            const found = allItems.find(x => x.item.id === target);
            showPane(target, found ? found.item.label.replace('\n', ' ') : winTitle, false);
        }
    });
    fwdBtn.connect('clicked', () => {
        if (histIdx < history.length - 1) {
            histIdx++;
            const target = history[histIdx];
            const found = allItems.find(x => x.item.id === target);
            showPane(target, found ? found.item.label.replace('\n', ' ') : winTitle, false);
        }
    });

    searchEntry.connect('search-changed', () => {
        const q = searchEntry.get_text().trim().toLowerCase();
        for (const {btn, item} of allItems) {
            btn.remove_css_class('dimmed');
            btn.remove_css_class('matched');
            if (!q) continue;
            const hay = `${item.label} ${item.id} ${item.keywords}`.toLowerCase();
            if (hay.includes(q)) btn.add_css_class('matched');
            else btn.add_css_class('dimmed');
        }
    });

    tv.set_content(stack);
    win.set_content(tv);
    win.present();
});

app.run([System.programInvocationName, ...ARGV]);
