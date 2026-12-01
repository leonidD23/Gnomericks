import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {ACCENT_PALETTES} from './palette.js';

// Gnomericks — тема приложений (GTK3/GTK4) + интеграция с системой.
//
// Философия: не трогаем gsettings (color-scheme/gtk-theme/accent — только читаем)
// и не пишем в чужие конфиги (kdeglobals, QT). Допустимо лишь:
//   1. Генерировать theme-консистентные CSS с точными hex-градиентами (эталон —
//      debug-меню в настройках) в ~/.config/gtk-{3,4}.0/gnomericks и добавлять
//      @import в стандартный gtk.css (с корректным удалением при отключении).
//   2. Синхронизировать GTK3-тёмную тему (gtk-application-prefer-dark-theme) с
//      системным color-scheme — стандартный механизм GTK3.
//   3. Дать flatpak-приложениям доступ к host-конфигу GTK через стандартный
//      `flatpak override` (user-level).
// CSS перегенерируется при смене color-scheme (светлая/тёмная) и accent-color.

const MARKER_BEGIN = '/* Gnomericks - managed styles: begin */';
const MARKER_END = '/* Gnomericks - managed styles: end */';
const OLD_MARKER_REGEX = /\/\* Gnomericks - window buttons: begin \*\/[\s\S]*?\/\* Gnomericks - window buttons: end \*\/\n?/g;
const MANAGED_BLOCK_REGEX = /\/\* Gnomericks - managed styles: begin \*\/[\s\S]*?\/\* Gnomericks - managed styles: end \*\/\n?/g;

export class GtkButtonsManager {
    constructor(extensionPath, settings) {
        this._extensionPath = extensionPath;
        this._settings = settings;
        this._ifaceSettings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});

        this._conns = [
            [settings, settings.connect('changed::enable-window-buttons', () => this.sync())],
            [settings, settings.connect('changed::enable-app-theme', () => this.sync())],
            [this._ifaceSettings, this._ifaceSettings.connect('changed::color-scheme', () => this.sync())],
            [this._ifaceSettings, this._ifaceSettings.connect('changed::accent-color', () => this.sync())],
        ];

        this.sync();
        this._ensureFlatpakAccess();
    }

    _resolveDarkMode() {
        // Только чтение — светлая/тёмная схема управляется системой.
        const scheme = this._ifaceSettings?.get_string('color-scheme') || 'default';
        return scheme === 'prefer-dark';
    }

    _resolveAccent() {
        try {
            const accent = this._ifaceSettings?.get_string('accent-color') || 'blue';
            if (ACCENT_PALETTES[accent])
                return accent;
        } catch (_e) {}
        return 'blue';
    }

    _configBase(version) {
        return GLib.build_filenamev([GLib.get_user_config_dir(), 'gtk-' + version + '.0']);
    }

    // ================= GTK4 CSS (точные hex-градиенты) =================
    _buildGtk4Css(isDark, pal) {
        const btnGrad = isDark
            ? 'linear-gradient(to bottom, #444750 0%, #363941 52%, #2c2f36 100%)'
            : 'linear-gradient(to bottom, #ffffff 0%, #f2f4f7 52%, #e1e4e9 100%)';
        const btnHover = isDark
            ? 'linear-gradient(to bottom, #4a4d57 0%, #3b3e47 52%, #30333a 100%)'
            : 'linear-gradient(to bottom, #ffffff 0%, #f6f8fa 52%, #e6e9ee 100%)';
        const btnActive = isDark
            ? 'linear-gradient(to bottom, #242830 0%, #323640 100%)'
            : 'linear-gradient(to bottom, #b8bec8 0%, #cfd4dc 100%)';
        const btnToggle = isDark
            ? 'linear-gradient(to bottom, #24272e 0%, #2f333c 100%)'
            : 'linear-gradient(to bottom, #c6cbd4 0%, #dadfe6 100%)';
        const knobGrad = isDark
            ? 'linear-gradient(to bottom, #68707c 0%, #2a2e36 100%)'
            : 'linear-gradient(to bottom, #ffffff 0%, #c3cad2 100%)';
        const hbGrad = isDark
            ? 'linear-gradient(to bottom, #34373c 0%, #24262a 55%, #1c1e21 100%)'
            : 'linear-gradient(to bottom, #e4e7ec 0%, #c8ccd4 52%, #b6bac2 100%)';
        const hbBackdrop = isDark
            ? 'linear-gradient(to bottom, #2a2c30 0%, #202226 100%)'
            : 'linear-gradient(to bottom, #eff1f4 0%, #dcdfe5 100%)';
        const sidebarBg = isDark ? '#25272b' : '#dde2ea';
        const sidebarBorder = isDark ? 'rgba(0, 0, 0, 0.45)' : 'rgba(0, 0, 0, 0.18)';
        const fg = isDark ? '#f2f2f5' : '#141416';

        return `/* Gnomericks Mavericks GTK4 theme (${isDark ? 'dark' : 'light'}, ${pal.end}) */
toolbarview > .top-bar, headerbar, .titlebar:not(headerbar) {
    background-image: ${hbGrad};
    background-color: ${isDark ? '#24262a' : '#c8ccd4'};
    color: ${fg};
    border-bottom: 1px solid ${isDark ? '#0e0f11' : '#8c9099'};
}
toolbarview > .top-bar:backdrop, headerbar:backdrop, .titlebar:not(headerbar):backdrop {
    background-image: ${hbBackdrop};
    background-color: ${isDark ? '#202226' : '#dcdfe5'};
    color: alpha(${fg}, 0.65);
    box-shadow: none;
}
toolbarview > .top-bar headerbar, toolbarview > .top-bar headerbar:backdrop {
    background: none; background-image: none; background-color: transparent;
    border-bottom: none; box-shadow: none; margin: 0; padding-top: 0;
}
window.csd > headerbar.titlebar {
    min-height: 0; padding: 0; margin: 0; border: none;
    background: none; background-image: none; box-shadow: none;
}

button:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.path-button),
headerbar button:not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.path-button),
.toolbar button:not(.close):not(.minimize):not(.maximize),
menubutton > button:not(.close):not(.minimize):not(.maximize) {
    background-image: ${btnGrad};
    background-color: ${isDark ? '#363941' : '#f2f4f7'};
    color: ${fg};
    border: 1px solid ${isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(0, 0, 0, 0.28)'};
    border-radius: 6px;
    box-shadow: inset 0 1px 0 ${isDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(255, 255, 255, 0.85)'}, 0 1px 1px rgba(0, 0, 0, 0.14);
}
button:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.path-button):hover,
headerbar button:not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.path-button):hover,
.toolbar button:not(.close):not(.minimize):not(.maximize):hover,
menubutton > button:not(.close):not(.minimize):not(.maximize):hover {
    background-image: ${btnHover};
}
button:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.path-button):active,
button:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.path-button):checked,
.toolbar button:not(.close):not(.minimize):not(.maximize):active,
.toolbar button:not(.close):not(.minimize):not(.maximize):checked {
    background-image: ${btnActive};
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.30);
}
button.toggle:not(.accent-button):checked, viewswitcher button:checked {
    background-image: ${btnToggle};
    background-color: ${isDark ? '#282b33' : '#ced3dc'};
    box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.42);
    border-color: rgba(0, 0, 0, 0.48);
}

.linked > button { margin: 0; }
.linked > button:not(:first-child) { border-top-left-radius: 0; border-bottom-left-radius: 0; border-left-width: 0; }
.linked > button:not(:last-child) { border-top-right-radius: 0; border-bottom-right-radius: 0; }
.linked > button:first-child { border-top-left-radius: 6px; border-bottom-left-radius: 6px; }
.linked > button:last-child { border-top-right-radius: 6px; border-bottom-right-radius: 6px; }

button.suggested-action {
    background-image: linear-gradient(to bottom, color-mix(in srgb, ${pal.start} 60%, #ffffff), ${pal.end});
    background-color: ${pal.end};
    color: #ffffff;
    border: 1px solid ${pal.border};
    border-radius: 5px;
}
button.destructive-action {
    background-image: linear-gradient(to bottom, #f26d6d, #c42727);
    background-color: #c42727;
    color: #ffffff;
    border: 1px solid #941a1a;
    border-radius: 6px;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.30);
}
selection, *:selected {
    background-image: linear-gradient(to bottom, ${pal.start}, ${pal.end});
    background-color: ${pal.end};
    color: #ffffff;
}
scale highlight, progressbar progress, levelbar block.filled {
    background-image: linear-gradient(to bottom, ${pal.start}, ${pal.end});
    background-color: ${pal.end};
    border-color: ${pal.border};
}
switch:checked {
    background-color: ${pal.end};
    border-color: ${pal.border};
}
entry:focus-within, entry:focus {
    border-color: ${pal.end};
    box-shadow: 0 0 0 2px ${pal.soft};
}

checkbutton > check {
    border-radius: 4px;
    background-color: ${isDark ? '#3b3e47' : '#ffffff'};
    border: 1px solid ${isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(0, 0, 0, 0.28)'};
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24);
    min-width: 20px; min-height: 20px;
}
checkbutton:checked > check {
    background-image: linear-gradient(to bottom, ${pal.start}, ${pal.end});
    background-color: ${pal.end};
    border-color: ${pal.border};
    color: #ffffff;
}
checkbutton > radio {
    -gtk-icon-size: 12px;
    border-radius: 99px;
    background-color: ${isDark ? '#3b3e47' : '#ffffff'};
    border: 1px solid ${isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(0, 0, 0, 0.28)'};
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24);
    min-width: 12px; min-height: 12px;
}
checkbutton:checked > radio {
    background-image: linear-gradient(to bottom, ${pal.start}, ${pal.end});
    background-color: ${pal.end};
    border-color: ${pal.border};
    color: #000000;
}

scale trough {
    min-height: 4px; border-radius: 99px;
    background-color: ${isDark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(0, 0, 0, 0.18)'};
    border: 1px solid rgba(0, 0, 0, 0.18);
}
scale slider {
    min-width: 16px; min-height: 16px; border-radius: 99px;
    background-image: ${knobGrad};
    background-color: ${isDark ? '#2a2e36' : '#c3cad2'};
    border: 1px solid ${isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(0, 0, 0, 0.28)'};
    box-shadow: none;
}

switch {
    border-radius: 99px;
    border: 1px solid rgba(0, 0, 0, 0.26);
    background-color: ${isDark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(0, 0, 0, 0.18)'};
}
switch > slider {
    border-radius: 99px;
    background-image: ${knobGrad};
    background-color: ${isDark ? '#2a2e36' : '#c3cad2'};
    border: 1px solid rgba(0, 0, 0, 0.26);
    box-shadow: none;
}

dropdown > button, combobox > box > button {
    border-radius: 6px; padding: 2px 24px 2px 10px; min-height: 22px;
    border: 1px solid ${isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(0, 0, 0, 0.28)'};
    background-color: ${isDark ? '#363941' : '#f2f4f7'};
    color: ${fg};
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 1px 1px rgba(0, 0, 0, 0.14);
}
dropdown > button:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.path-button) {
    background-image: -gtk-scaled(url("osx-popup-arrows.png"), url("osx-popup-arrows@2.png"));
    background-repeat: no-repeat;
    background-position: right center;
    background-size: 18px 15px;
}
dropdown > button > box > arrow {
    opacity: 0;
    min-width: 0;
}

entry, searchentry, entry.search {
    border-radius: 5px;
    border: 1px solid ${isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(0, 0, 0, 0.28)'};
}
searchentry, entry.search { border-radius: 14px; padding-left: 8px; padding-right: 8px; }

navigation-sidebar, .navigation-sidebar {
    background-color: ${sidebarBg};
    color: ${fg};
    border-right: 1px solid ${sidebarBorder};
}
navigation-sidebar row, .navigation-sidebar row { border-radius: 6px; margin: 1px 6px; }
navigation-sidebar row:selected, .navigation-sidebar row:selected {
    background-image: linear-gradient(to bottom, ${pal.start}, ${pal.end});
    background-color: ${pal.end};
    color: #ffffff; font-weight: 600;
}

tabbar tab { border-radius: 5px; margin: 3px 2px; padding: 3px 10px; color: ${fg}; }
tabbar tab:selected, tabbar tab:checked {
    background-image: ${btnGrad};
    color: ${fg};
    border: 1px solid ${isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(0, 0, 0, 0.28)'};
}
tabbar tab:selected label, tabbar tab:selected image, tabbar tab:checked label, tabbar tab:checked image { color: ${fg}; }

popover listview > row, popover listview.inline > row { border-radius: 5px; }
popover listview > row:hover, popover listview > row:selected,
popover listview.inline > row:hover, popover listview.inline > row:selected {
    background-image: linear-gradient(to bottom, ${pal.start}, ${pal.end});
    background-color: ${pal.end};
    color: #ffffff;
}
popover listview > row:hover label, popover listview > row:selected label,
popover listview > row:hover image, popover listview > row:selected image { color: #ffffff; }

scrollbar slider {
    border-radius: 4px; min-width: 7px; min-height: 7px;
    background-color: ${isDark ? 'rgba(255, 255, 255, 0.30)' : 'rgba(0, 0, 0, 0.30)'};
}
scrollbar slider:hover { background-color: ${isDark ? 'rgba(255, 255, 255, 0.48)' : 'rgba(0, 0, 0, 0.48)'}; }

button.pill { border-radius: 13px; }
`;
    }

    // ================= GTK3 CSS (shade по теме + акцент) =================
    _buildGtk3Css(pal) {
        return `/* Gnomericks Mavericks GTK3 theme */
menubar, .menubar, headerbar, .titlebar:not(headerbar) {
    background-image: linear-gradient(to bottom, shade(@theme_bg_color, 1.04) 0%, shade(@theme_bg_color, 0.90) 54%, shade(@theme_bg_color, 0.82) 100%);
    background-color: shade(@theme_bg_color, 0.90);
    color: @theme_fg_color;
    border-bottom: 1px solid shade(@theme_bg_color, 0.65);
    margin: 0; box-shadow: none;
}
headerbar:backdrop, .titlebar:not(headerbar):backdrop {
    background-image: linear-gradient(to bottom, shade(@theme_bg_color, 1.02) 0%, shade(@theme_bg_color, 0.95) 100%);
    color: alpha(@theme_fg_color, 0.65);
}

button:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.path-button),
headerbar button:not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.path-button),
.toolbar button:not(.close):not(.minimize):not(.maximize),
actionbar button:not(.flat):not(.suggested-action):not(.destructive-action),
button.raised, button.file, button.color, button.font,
togglebutton:not(.flat):not(.suggested-action):not(.destructive-action),
menubutton > button:not(.close):not(.minimize):not(.maximize),
filechooserbutton > button, colorbutton > button, fontbutton > button, appchooserbutton > button,
combobox > box > button, stackswitcher > button, spinbutton:not(.vertical) > button {
    background-image: linear-gradient(to bottom, shade(@theme_bg_color, 1.12) 0%, shade(@theme_bg_color, 1.00) 52%, shade(@theme_bg_color, 0.90) 100%);
    background-color: shade(@theme_bg_color, 1.00);
    color: @theme_fg_color;
    border: 1px solid alpha(#000000, 0.36);
    border-radius: 6px;
    box-shadow: inset 0 1px 0 alpha(#ffffff, 0.24), 0 1px 1px alpha(#000000, 0.14);
}
button:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.path-button):hover,
headerbar button:not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.path-button):hover,
.toolbar button:not(.close):not(.minimize):not(.maximize):hover,
button.raised:hover, togglebutton:not(.flat):not(.suggested-action):not(.destructive-action):hover,
menubutton > button:not(.close):not(.minimize):not(.maximize):hover,
combobox > box > button:hover, stackswitcher > button:hover {
    background-image: linear-gradient(to bottom, shade(@theme_bg_color, 1.15) 0%, shade(@theme_bg_color, 1.02) 52%, shade(@theme_bg_color, 0.92) 100%);
}
button:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.path-button):active,
button:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.path-button):checked,
togglebutton:not(.flat):not(.suggested-action):not(.destructive-action):checked,
stackswitcher > button:checked,
headerbar button:not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.path-button):active,
headerbar button:not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.path-button):checked {
    background-image: linear-gradient(to bottom, shade(@theme_bg_color, 0.80) 0%, shade(@theme_bg_color, 0.88) 100%);
    background-color: shade(@theme_bg_color, 0.84);
    box-shadow: inset 0 1px 3px alpha(#000000, 0.42);
    border-color: alpha(#000000, 0.48);
}

.linked > button { border-radius: 0; border-right-width: 0; margin: 0; }
.linked > button:first-child { border-top-left-radius: 6px; border-bottom-left-radius: 6px; }
.linked > button:last-child { border-top-right-radius: 6px; border-bottom-right-radius: 6px; border-right: 1px solid alpha(#000000, 0.36); }

selection, *:selected {
    background-image: linear-gradient(to bottom, ${pal.start}, ${pal.end});
    background-color: ${pal.end};
    color: #ffffff;
}
button.suggested-action {
    background-image: linear-gradient(to bottom, ${pal.start}, ${pal.end});
    background-color: ${pal.end};
    color: #ffffff;
    border: 1px solid ${pal.border};
    border-radius: 6px;
}
button.destructive-action {
    background-image: linear-gradient(to bottom, #f26d6d, #c42727);
    background-color: #c42727;
    color: #ffffff;
    border: 1px solid #941a1a;
    border-radius: 6px;
}

checkbutton check {
    border-radius: 4px;
    background-color: shade(@theme_bg_color, 1.12);
    border: 1px solid alpha(#000000, 0.36);
    box-shadow: inset 0 1px 0 alpha(#ffffff, 0.24);
    min-width: 18px; min-height: 18px;
}
radiobutton radio {
    border-radius: 99px;
    background-color: shade(@theme_bg_color, 1.12);
    border: 1px solid alpha(#000000, 0.36);
    box-shadow: inset 0 1px 0 alpha(#ffffff, 0.24);
    min-width: 16px; min-height: 16px;
    margin: 1px;
}
checkbutton check:checked {
    background-image: linear-gradient(to bottom, ${pal.start}, ${pal.end});
    background-color: ${pal.end};
    border-color: ${pal.border};
    color: #ffffff;
}
radiobutton radio:checked {
    background-image: linear-gradient(to bottom, ${pal.start}, ${pal.end});
    background-color: ${pal.end};
    border-color: ${pal.border};
    color: #000000;
}
combobox > box > button {
    background-image: -gtk-scaled(url("osx-popup-arrows.png"), url("osx-popup-arrows@2.png")), linear-gradient(to bottom, shade(@theme_bg_color, 1.12) 0%, shade(@theme_bg_color, 1.00) 52%, shade(@theme_bg_color, 0.90) 100%);
    background-repeat: no-repeat;
    background-position: right center, center;
    background-size: 18px 15px, auto;
}
combobox arrow { opacity: 0; min-width: 0; margin: 0; padding: 0; }

scale trough {
    min-height: 4px; border-radius: 99px;
    background-color: alpha(@theme_fg_color, 0.20);
    border: 1px solid alpha(#000000, 0.18);
}
scale highlight { background-color: ${pal.end}; }
scale slider {
    min-width: 16px; min-height: 16px; border-radius: 99px;
    background-image: linear-gradient(to bottom, shade(@theme_bg_color, 1.12), shade(@theme_bg_color, 0.90));
    background-color: shade(@theme_bg_color, 1.00);
    border: 1px solid alpha(#000000, 0.36);
}

switch { border-radius: 99px; border: 1px solid alpha(#000000, 0.26); background-color: alpha(@theme_fg_color, 0.20); }
switch:checked { background-color: ${pal.end}; border-color: ${pal.border}; }
switch slider {
    border-radius: 99px;
    background-image: linear-gradient(to bottom, shade(@theme_bg_color, 1.12), shade(@theme_bg_color, 0.90));
    background-color: shade(@theme_bg_color, 1.00);
    border: 1px solid alpha(#000000, 0.26);
}

entry { border-radius: 5px; border: 1px solid alpha(#000000, 0.34); }
entry:focus { border-color: ${pal.end}; }

placessidebar, placessidebar list, .sidebar, .sidebar list, stacksidebar, stacksidebar list {
    background-color: mix(@theme_bg_color, #6a7c96, 0.14);
    color: @theme_fg_color;
    border-right: 1px solid shade(@theme_bg_color, 0.78);
}
placessidebar row, .sidebar row, stacksidebar row { color: @theme_fg_color; border-radius: 6px; margin: 1px 6px; }
placessidebar row:selected, .sidebar row:selected, stacksidebar row:selected {
    background-image: linear-gradient(to bottom, ${pal.start}, ${pal.end});
    background-color: ${pal.end};
    color: #ffffff;
}

button.pill { border-radius: 13px; }
scrollbar slider { border-radius: 4px; min-width: 7px; min-height: 7px; background-color: alpha(@theme_fg_color, 0.30); }
scrollbar slider:hover { background-color: alpha(@theme_fg_color, 0.48); }
progressbar progress { background-image: linear-gradient(to bottom, ${pal.start}, ${pal.end}); background-color: ${pal.end}; }
`;
    }

    _writeAppCss(version, isDark, pal) {
        const css = version === '4' ? this._buildGtk4Css(isDark, pal) : this._buildGtk3Css(pal);
        const outPath = GLib.build_filenamev([this._configBase(version), 'gnomericks', 'mavericks-app-gtk' + version + '.css']);
        GLib.mkdir_with_parents(GLib.path_get_dirname(outPath), 0o755);
        const file = Gio.File.new_for_path(outPath);
        const bytes = new TextEncoder().encode(css);
        try {
            if (file.query_exists(null)) {
                // Пишем «на месте» (тот же inode), чтобы мониторинг GTK мгновенно
                // заметил изменение при переключении светлой/тёмной темы.
                const io = file.open_readwrite(null);
                io.truncate_fn(0, null);
                io.get_output_stream().write_all(bytes, null);
                io.close(null);
            } else {
                file.replace_contents(bytes, null, false, Gio.FileCreateFlags.NONE, null);
            }
        } catch (_e) {
            try { file.replace_contents(bytes, null, false, Gio.FileCreateFlags.NONE, null); } catch (_e2) {}
        }
    }

    _syncTitlebuttons(version) {
        const destCss = GLib.build_filenamev([this._configBase(version), 'gnomericks']);
        const destIcons = GLib.build_filenamev([this._configBase(version), 'icons', 'titlebuttons']);
        GLib.mkdir_with_parents(destCss, 0o755);
        GLib.mkdir_with_parents(destIcons, 0o755);
        const cssDir = GLib.build_filenamev([this._extensionPath, 'css']);
        const src = Gio.File.new_for_path(GLib.build_filenamev([cssDir, 'titlebuttons' + version + '.css']));
        if (src.query_exists(null))
            src.copy(Gio.File.new_for_path(GLib.build_filenamev([destCss, 'titlebuttons' + version + '.css'])), Gio.FileCopyFlags.OVERWRITE, null, null);
        for (const name of ['osx-popup-arrows.png', 'osx-popup-arrows@2.png']) {
            const arrowSrc = Gio.File.new_for_path(GLib.build_filenamev([cssDir, name]));
            if (arrowSrc.query_exists(null))
                arrowSrc.copy(Gio.File.new_for_path(GLib.build_filenamev([destCss, name])), Gio.FileCopyFlags.OVERWRITE, null, null);
        }
        const srcIconsDir = GLib.build_filenamev([this._extensionPath, 'icons', 'titlebuttons']);
        const dir = Gio.File.new_for_path(srcIconsDir);
        if (dir.query_exists(null)) {
            const enumerator = dir.enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NONE, null);
            let info;
            while ((info = enumerator.next_file(null)) !== null) {
                const fname = info.get_name();
                if (fname.endsWith('.png')) {
                    const isrc = Gio.File.new_for_path(GLib.build_filenamev([srcIconsDir, fname]));
                    isrc.copy(Gio.File.new_for_path(GLib.build_filenamev([destIcons, fname])), Gio.FileCopyFlags.OVERWRITE, null, null);
                }
            }
        }
    }

    _buildManagedBlock(version) {
        const enableBtns = this._settings?.get_boolean('enable-window-buttons') ?? false;
        const enableApp = this._settings?.get_boolean('enable-app-theme') ?? true;
        const imports = [];
        if (enableApp)
            imports.push('@import url("gnomericks/mavericks-app-gtk' + version + '.css");');
        if (enableBtns)
            imports.push('@import url("gnomericks/titlebuttons' + version + '.css");');
        if (imports.length === 0)
            return '';
        return MARKER_BEGIN + '\n' + imports.join('\n') + '\n' + MARKER_END + '\n';
    }

    _processUserGtkFile(filePath, managedBlock) {
        try {
            const file = Gio.File.new_for_path(filePath);
            const exists = file.query_exists(null);
            if (!exists && !managedBlock)
                return;
            let original = '';
            if (exists) {
                const [ok, contents] = file.load_contents(null);
                if (ok)
                    original = new TextDecoder('utf-8').decode(contents);
            }
            const userContent = original.replace(OLD_MARKER_REGEX, '').replace(MANAGED_BLOCK_REGEX, '');
            const newContent = userContent + (userContent && !userContent.endsWith('\n') && managedBlock ? '\n' : '') + managedBlock;
            // Всегда перезаписываем gtk.css (даже при том же содержимом) — это «касание»
            // файла, по которому GTK перечитывает @import-и и мгновенно подхватывает
            // обновлённый mavericks-app-gtk*.css при смене темы.
            const isSymlink = exists && file.query_info('standard::is-symlink',
                Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null).get_is_symlink();
            if (!newContent.trim() && !isSymlink) {
                file.delete(null);
                return;
            }
            GLib.mkdir_with_parents(file.get_parent().get_path(), 0o755);
            file.replace_contents(newContent, null, false, Gio.FileCreateFlags.NONE, null);
        } catch (_e) {}
    }

    // Синхронизируем GTK3-тёмную тему с системным color-scheme.
    _syncGtk3Dark(isDark) {
        try {
            const preferDark = isDark ? '1' : '0';
            const iniPath = GLib.build_filenamev([GLib.get_user_config_dir(), 'gtk-3.0', 'settings.ini']);
            const file = Gio.File.new_for_path(iniPath);
            let lines = [];
            if (file.query_exists(null)) {
                const [ok, contents] = file.load_contents(null);
                if (ok)
                    lines = new TextDecoder('utf-8').decode(contents).split('\n');
            }
            const filtered = lines.filter(l => l.trim() !== '' && !l.startsWith('gtk-application-prefer-dark-theme='));
            if (!filtered.some(l => l.trim() === '[Settings]'))
                filtered.unshift('[Settings]');
            filtered.push('gtk-application-prefer-dark-theme=' + preferDark);
            GLib.mkdir_with_parents(file.get_parent().get_path(), 0o755);
            file.replace_contents(filtered.join('\n') + '\n', null, false, Gio.FileCreateFlags.NONE, null);
        } catch (_e) {}
    }

    // Даём flatpak-приложениям доступ к host-конфигу GTK.
    _ensureFlatpakAccess() {
        try {
            if (!GLib.find_program_in_path('flatpak'))
                return;
            GLib.spawn_command_line_async(
                'flatpak override --user --filesystem=xdg-config/gtk-3.0:ro --filesystem=xdg-config/gtk-4.0:ro');
        } catch (_e) {}
    }

    sync() {
        const isDark = this._resolveDarkMode();
        const pal = ACCENT_PALETTES[this._resolveAccent()] || ACCENT_PALETTES.blue;
        for (const version of ['3', '4']) {
            this._writeAppCss(version, isDark, pal);
            this._syncTitlebuttons(version);
            const filePath = GLib.build_filenamev([this._configBase(version), 'gtk.css']);
            this._processUserGtkFile(filePath, this._buildManagedBlock(version));
        }
        this._syncGtk3Dark(isDark);
    }

    destroy() {
        for (const [obj, id] of this._conns || []) {
            try { obj.disconnect(id); } catch (_e) {}
        }
        this._conns = null;
        this._ifaceSettings = null;
        this._settings = null;
        for (const version of ['3', '4']) {
            const filePath = GLib.build_filenamev([this._configBase(version), 'gtk.css']);
            this._processUserGtkFile(filePath, '');
        }
    }
}
