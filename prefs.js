import GLib from 'gi://GLib';
import Adw from 'gi://Adw';
import Gtk from 'gi://Gtk';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';
import Cairo from 'gi://cairo';
import {ACCENT_NAMES, ACCENT_SWATCH, gtkPaletteRgb} from './palette.js';

const THEME_OPTIONS = ['auto', 'light', 'dark'];
const PANEL_OPTIONS = ['default', 'compact'];
const PANEL_APPEARANCE_OPTIONS = ['solid', 'acrylic', 'transparent'];

function detectDistroPkgManager() {
    let id = '';
    let idLike = '';
    let pretty = 'Linux';
    try {
        if (GLib.file_test('/etc/os-release', GLib.FileTest.EXISTS)) {
            const [ok, bytes] = GLib.file_get_contents('/etc/os-release');
            if (ok) {
                const txt = new TextDecoder().decode(bytes);
                for (const line of txt.split('\n')) {
                    const clean = (v) => v.trim().replace(/^["']|["']$/g, '');
                    if (line.startsWith('ID='))
                        id = clean(line.slice(3)).toLowerCase();
                    else if (line.startsWith('ID_LIKE='))
                        idLike = clean(line.slice(8)).toLowerCase();
                    else if (line.startsWith('PRETTY_NAME='))
                        pretty = clean(line.slice(12));
                }
            }
        }
    } catch (_e) {}

    const tokens = `${id} ${idLike}`.split(/\s+/).filter(Boolean);
    const has = (...names) => names.some(n => tokens.includes(n));

    if (has('debian', 'ubuntu', 'linuxmint', 'pop', 'elementary', 'kali', 'zorin')) {
        return {
            distro: pretty,
            manager: 'apt',
            cmdPrefix: 'sudo apt install -y',
            pkgs: {dconf: 'dconf-cli', dashToDock: 'gnome-shell-extension-dashtodock'},
        };
    }
    if (has('fedora', 'rhel', 'centos', 'nobara', 'rocky', 'almalinux')) {
        return {
            distro: pretty,
            manager: 'dnf',
            cmdPrefix: 'sudo dnf install -y',
            pkgs: {dconf: 'dconf', dashToDock: 'gnome-shell-extension-dash-to-dock'},
        };
    }
    if (has('arch', 'manjaro', 'endeavouros', 'cachyos', 'garuda', 'artix')) {
        return {
            distro: pretty,
            manager: 'pacman',
            cmdPrefix: 'sudo pacman -S --needed',
            pkgs: {dconf: 'dconf', dashToDock: 'gnome-shell-extension-dash-to-dock'},
        };
    }
    if (has('opensuse', 'opensuse-tumbleweed', 'opensuse-leap', 'suse')) {
        return {
            distro: pretty,
            manager: 'zypper',
            cmdPrefix: 'sudo zypper install -y',
            pkgs: {dconf: 'dconf', dashToDock: 'gnome-shell-extension-dash-to-dock'},
        };
    }
    return {
        distro: pretty,
        manager: null,
        cmdPrefix: null,
        pkgs: {dconf: 'dconf / dconf-cli', dashToDock: 'gnome-shell-extension-dash-to-dock'},
    };
}

export default class GnomericksPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const extVersion = this.metadata?.version ?? 1;

        window.set_title('Gnomericks');
        window.set_default_size(700, 620);
        window.set_size_request(620, 520);

        const subCss = new Gtk.CssProvider();
        subCss.load_from_data(
            'row.gnomericks-subrow { background-color: alpha(currentColor, 0.032); } ' +
            'button.gnomericks-subbtn, button.gnomericks-subbtn:hover { font-size: 0.9em; padding: 4px 14px; min-height: 26px; background-image: linear-gradient(to bottom, color-mix(in srgb, @window_bg_color 78%, #eef4ff) 0%, color-mix(in srgb, @window_bg_color 84%, #8e9bb8) 52%, color-mix(in srgb, @window_bg_color 82%, #505a73) 100%); background-color: color-mix(in srgb, @window_bg_color 84%, #8e9bb8); border: 1px solid alpha(#000000, 0.38); box-shadow: inset 0 1px 0 alpha(#ffffff, 0.28), 0 1px 1px alpha(#000000, 0.14); transition: none; } ' +
            'listview.inline { background: none; background-image: none; background-color: transparent; border: none; box-shadow: none; } ' +
            'label.gnomericks-hero-title { font-size: 1.45em; font-weight: 800; letter-spacing: 0.04em; } ' +
            'label.gnomericks-hero-desc { font-size: 0.95em; } ' +
            'label.gnomericks-hero-meta { font-size: 0.86em; font-weight: 600; opacity: 0.72; } ' +
            'box.gnomericks-timepill { border-radius: 9px; background-color: alpha(currentColor, 0.065); border: 1px solid alpha(currentColor, 0.14); padding: 2px 8px; } ' +
            'spinbutton.gnomericks-timespin { background: none; border: none; box-shadow: none; min-height: 24px; padding: 0 2px; font-weight: 700; font-variant-numeric: tabular-nums; } ' +
            'spinbutton.gnomericks-timespin > text { background: none; border: none; box-shadow: none; min-width: 22px; padding: 0; } ' +
            'spinbutton.gnomericks-timespin > button { background: none; border: none; box-shadow: none; min-width: 18px; min-height: 18px; padding: 0; opacity: 0.72; } ' +
            'spinbutton.gnomericks-timespin > button:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.gnomericks-swatchbtn).down { border-top-left-radius: 6px; border-bottom-left-radius: 6px; border-top-right-radius: 0; border-bottom-right-radius: 0; border-right: none; margin-right: 0; } ' +
            'spinbutton.gnomericks-timespin > button:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.gnomericks-swatchbtn).up { border-top-right-radius: 6px; border-bottom-right-radius: 6px; border-top-left-radius: 0; border-bottom-left-radius: 0; border-left: none; margin-left: 0; background-color: transparent; background-image: linear-gradient(to bottom, alpha(currentColor, 0.18), alpha(currentColor, 0.18)); background-size: 1px 70%; background-position: left center; background-repeat: no-repeat; } ' +
            'spinbutton.gnomericks-timespin > button:hover { background-color: alpha(currentColor, 0.12); opacity: 1; filter: none; } ' +
            'label.gnomericks-timecolon { font-weight: 800; opacity: 0.75; padding: 0 2px; }',
            -1
        );
        Gtk.StyleContext.add_provider_for_display(window.get_display(), subCss, Gtk.STYLE_PROVIDER_PRIORITY_USER + 1);

        const styleMgr = Adw.StyleManager.get_default();
        const ifaceSettings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        const getAccentPal = () => {
            let key = 'blue';
            try { key = ifaceSettings.get_string('accent-color') || 'blue'; } catch (_e) {}
            return gtkPaletteRgb(key);
        };
        const mixWhite = (rgb, t) => [
            rgb[0] + (1 - rgb[0]) * t,
            rgb[1] + (1 - rgb[1]) * t,
            rgb[2] + (1 - rgb[2]) * t,
        ];

        const cssDir = GLib.build_filenamev([this.path, 'css']);
        GLib.mkdir_with_parents(cssDir, 0o755);
        const sliderBase = GLib.build_filenamev([cssDir, 'osx-slider-thumb']);
        const popupBase = GLib.build_filenamev([cssDir, 'osx-popup-arrows']);
        const radioUBase = GLib.build_filenamev([cssDir, 'osx-radio-unchecked']);
        const radioCBase = GLib.build_filenamev([cssDir, 'osx-radio-checked']);
        const swKnobBase = GLib.build_filenamev([cssDir, 'osx-switch-knob']);

        const checkCss = new Gtk.CssProvider();
        const syncPrefsControls = () => {
            const isDark = styleMgr.dark;
            const rad = Math.PI / 180;
            try {
                for (const sc of new Array(1, 2)) {
                    const surf = new Cairo.ImageSurface(Cairo.Format.ARGB32, 18 * sc, 21 * sc);
                    const cr = new Cairo.Context(surf);
                    cr.scale(sc, sc);
                    const x = 1.0, y = 1.0, w = 16.0, shoulderY = 12.5, tipY = 20.0, r = 3.2;
                    cr.newSubPath();
                    cr.arc(x + r, y + r, r, 180 * rad, 270 * rad);
                    cr.arc(x + w - r, y + r, r, -90 * rad, 0);
                    cr.lineTo(x + w, shoulderY);
                    cr.lineTo(x + w / 2, tipY);
                    cr.lineTo(x, shoulderY);
                    cr.closePath();
                    const g = new Cairo.LinearGradient(0, y, 0, tipY);
                    if (isDark) {
                        g.addColorStopRGBA(0, 0.36, 0.38, 0.42, 1.0);
                        g.addColorStopRGBA(1, 0.22, 0.24, 0.27, 1.0);
                    } else {
                        g.addColorStopRGBA(0, 1.0, 1.0, 1.0, 1.0);
                        g.addColorStopRGBA(1, 0.87, 0.89, 0.91, 1.0);
                    }
                    cr.setSource(g);
                    cr.fillPreserve();
                    cr.setLineWidth(1.0);
                    cr.setSourceRGBA(isDark ? 0.08 : 0.52, isDark ? 0.09 : 0.54, isDark ? 0.10 : 0.58, 1.0);
                    cr.stroke();
                    cr.$dispose();
                    surf.writeToPNG(sc === 1 ? `${sliderBase}.png` : `${sliderBase}@2.png`);
                    surf.finish();

                    const pSurf = new Cairo.ImageSurface(Cairo.Format.ARGB32, 18 * sc, 15 * sc);
                    const pCr = new Cairo.Context(pSurf);
                    pCr.scale(sc, sc);
                    pCr.setSourceRGBA(isDark ? 0.90 : 0.17, isDark ? 0.91 : 0.19, isDark ? 0.93 : 0.22, 1.0);
                    pCr.moveTo(5.5, 2.0); pCr.lineTo(9.2, 6.0); pCr.lineTo(1.8, 6.0); pCr.closePath(); pCr.fill();
                    pCr.moveTo(1.8, 9.0); pCr.lineTo(9.2, 9.0); pCr.lineTo(5.5, 13.0); pCr.closePath(); pCr.fill();
                    pCr.$dispose();
                    pSurf.writeToPNG(sc === 1 ? `${popupBase}.png` : `${popupBase}@2.png`);
                    pSurf.finish();

                    const pal = getAccentPal();
                    for (const chk of new Array(false, true)) {
                        const rSurf = new Cairo.ImageSurface(Cairo.Format.ARGB32, 19 * sc, 19 * sc);
                        const rCr = new Cairo.Context(rSurf);
                        rCr.scale(sc, sc);
                        const cx = 9.5, cy = 9.5, rr = 8.2;
                        rCr.arc(cx, cy, rr, 0, Math.PI * 2);
                        const rg = new Cairo.LinearGradient(0, cy - rr, 0, cy + rr);
                        if (chk) {
                            const top = isDark ? mixWhite(pal.start, 0.26) : mixWhite(pal.start, 0.52);
                            const bot = isDark ? mixWhite(pal.end, 0.12) : mixWhite(pal.end, 0.28);
                            rg.addColorStopRGBA(0, top.at(0), top.at(1), top.at(2), 1.0);
                            rg.addColorStopRGBA(1, bot.at(0), bot.at(1), bot.at(2), 1.0);
                        } else if (isDark) {
                            rg.addColorStopRGBA(0, 0.25, 0.26, 0.29, 1.0);
                            rg.addColorStopRGBA(1, 0.16, 0.17, 0.19, 1.0);
                        } else {
                            rg.addColorStopRGBA(0, 1.0, 1.0, 1.0, 1.0);
                            rg.addColorStopRGBA(1, 0.88, 0.89, 0.91, 1.0);
                        }
                        rCr.setSource(rg);
                        rCr.fillPreserve();
                        rCr.setLineWidth(1.0);
                        if (chk) rCr.setSourceRGBA(isDark ? 0.08 : pal.border.at(0), isDark ? 0.09 : pal.border.at(1), isDark ? 0.10 : pal.border.at(2), 1.0);
                        else rCr.setSourceRGBA(isDark ? 0.09 : 0.55, isDark ? 0.10 : 0.57, isDark ? 0.11 : 0.61, 1.0);
                        rCr.stroke();
                        if (chk) {
                            rCr.arc(cx, cy + 0.6, 2.8, 0, Math.PI * 2);
                            rCr.setSourceRGBA(1, 1, 1, 0.52);
                            rCr.fill();
                            rCr.arc(cx, cy, 2.8, 0, Math.PI * 2);
                            rCr.setSourceRGBA(0.08, 0.09, 0.11, 1.0);
                            rCr.fill();
                        }
                        rCr.$dispose();
                        const base = chk ? radioCBase : radioUBase;
                        rSurf.writeToPNG(sc === 1 ? `${base}.png` : `${base}@2.png`);
                        rSurf.finish();
                    }

                    const kSurf = new Cairo.ImageSurface(Cairo.Format.ARGB32, 22 * sc, 22 * sc);
                    const kCr = new Cairo.Context(kSurf);
                    kCr.scale(sc, sc);
                    const kcx = 11.0, kcy = 11.0, kr = 9.5;
                    kCr.arc(kcx, kcy, kr, 0, Math.PI * 2);
                    const kg = new Cairo.LinearGradient(0, kcy - kr, 0, kcy + kr);
                    if (isDark) { kg.addColorStopRGBA(0, 0.32, 0.34, 0.38, 1.0); kg.addColorStopRGBA(1, 0.21, 0.23, 0.26, 1.0); }
                    else { kg.addColorStopRGBA(0, 1.0, 1.0, 1.0, 1.0); kg.addColorStopRGBA(1, 0.90, 0.91, 0.93, 1.0); }
                    kCr.setSource(kg); kCr.fillPreserve();
                    kCr.setLineWidth(1.0); kCr.setSourceRGBA(0, 0, 0, isDark ? 0.45 : 0.26); kCr.stroke();
                    kCr.$dispose();
                    kSurf.writeToPNG(sc === 1 ? `${swKnobBase}.png` : `${swKnobBase}@2.png`);
                    kSurf.finish();
                }
            } catch (_e) {}

            checkCss.load_from_data(
                `headerbar .gnomericks-nav-grp > button, headerbar button.gnomericks-showall, headerbar .gnomericks-nav-grp > button:disabled, headerbar button.gnomericks-showall:disabled { min-height: 24px; padding: 1px 7px; font-size: 13px; border-radius: 5px; transition: none; filter: none; border: 1px solid alpha(#000000, 0.36); box-shadow: inset 0 1px 0 alpha(#ffffff, ${isDark ? '0.16' : '0.88'}), 0 1px 1px alpha(#000000, 0.12); background-color: ${isDark ? '#363941' : '#f2f4f7'}; background-image: ${isDark ? 'linear-gradient(to bottom, #444750 0%, #363941 52%, #2c2f36 100%)' : 'linear-gradient(to bottom, #ffffff 0%, #f2f4f7 52%, #e1e4e9 100%)'}; } ` +
                                'checkbutton.gnomericks-osxcheck, checkbutton.gnomericks-osxcheck:focus, checkbutton.gnomericks-osxcheck:focus-visible { padding: 0; margin: 0; margin-left: -2px; border-spacing: 0; min-width: 20px; min-height: 20px; outline: none; box-shadow: none; } ' +
                'checkbutton.gnomericks-osxcheck > check { -gtk-icon-source: none; -gtk-icon-size: 0; background: none; border: none; box-shadow: none; min-width: 0; min-height: 0; margin: 0; padding: 0; opacity: 0; } ' +
                'scale trough { min-height: 4px; border-radius: 99px; background-color: alpha(currentColor, 0.18); border: 1px solid alpha(#000000, 0.18); } ' +
                `scale.horizontal slider, scale.horizontal.marks-after slider, scale.horizontal.marks-before slider { background-color: transparent; background-image: -gtk-scaled(url("file://${sliderBase}.png"), url("file://${sliderBase}@2.png")); background-repeat: no-repeat; background-position: center; background-size: 18px 21px; border: none; border-radius: 0; box-shadow: none; -gtk-icon-transform: none; transform: none; min-width: 18px; min-height: 21px; margin: -8px 0; } ` +
                `dropdown > button, combobox > box > button { border-radius: 6px; padding: 2px 24px 2px 10px; min-height: 22px; border: 1px solid alpha(#000000, 0.36); box-shadow: inset 0 1px 0 alpha(#ffffff, ${isDark ? '0.14' : '0.88'}), 0 1px 1px alpha(#000000, 0.08); background-image: -gtk-scaled(url("file://${popupBase}.png"), url("file://${popupBase}@2.png")), ${isDark ? 'linear-gradient(to bottom, #444750 0%, #363941 52%, #2c2f36 100%)' : 'linear-gradient(to bottom, #ffffff 0%, #f2f4f7 52%, #e1e4e9 100%)'}; background-repeat: no-repeat, no-repeat; background-position: right center, center; background-size: 18px 15px, auto; } ` +
                `dropdown button arrow, dropdown > button > box > arrow, combobox arrow { -gtk-icon-source: none; -gtk-icon-size: 0; color: transparent; opacity: 0; min-width: 0; min-height: 0; margin: 0; padding: 0; } ` +
                `row.combo > box > box:last-child, row.combo box.suffixes { border-radius: 6px; padding: 2px 24px 2px 10px; margin-top: 9px; margin-bottom: 9px; border: 1px solid alpha(#000000, 0.34); box-shadow: inset 0 1px 0 alpha(#ffffff, ${isDark ? '0.14' : '0.88'}), 0 1px 1px alpha(#000000, 0.08); background-color: ${isDark ? '#363941' : '#f2f4f7'}; background-image: -gtk-scaled(url("file://${popupBase}.png"), url("file://${popupBase}@2.png")), ${isDark ? 'linear-gradient(to bottom, #444750 0%, #363941 52%, #2c2f36 100%)' : 'linear-gradient(to bottom, #ffffff 0%, #f2f4f7 52%, #e1e4e9 100%)'}; background-repeat: no-repeat, no-repeat; background-position: right center, center; background-size: 18px 15px, auto; } ` +
                `row.combo box.suffixes label, row.combo listview.inline label { opacity: 1; color: @window_fg_color; font-weight: 500; } ` +
                `popover listview > row, popover listview.inline > row { border-radius: 5px; transition: none; } ` +
                `popover listview > row:hover, popover listview > row:selected, popover listview.inline > row:hover, popover listview.inline > row:selected { background-image: linear-gradient(to bottom, color-mix(in srgb, @accent_bg_color 74%, #ffffff), @accent_bg_color); background-color: @accent_bg_color; color: #ffffff; transition: none; } ` +
                `popover listview > row:hover label, popover listview > row:selected label, popover listview > row:hover image, popover listview > row:selected image, popover listview.inline > row:hover label, popover listview.inline > row:selected label, popover listview.inline > row:hover image, popover listview.inline > row:selected image { color: #ffffff; opacity: 1; transition: none; } ` +
                `popover listview > row, popover listview.inline > row { border-radius: 5px; transition: none; } ` +
            'listview.inline { background: none; background-image: none; background-color: transparent; border: none; box-shadow: none; } ' +
                `popover listview > row:hover label, popover listview > row:selected label, popover listview > row:hover image, popover listview > row:selected image, popover listview.inline > row:hover label, popover listview.inline > row:selected label, popover listview.inline > row:hover image, popover listview.inline > row:selected image { color: #ffffff; opacity: 1; transition: none; } ` +
                `row.combo image.dropdown-arrow { opacity: 0; min-width: 0; margin: 0; padding: 0; } ` +
                `button.gnomericks-swatchbtn { padding: 0; min-width: 26px; min-height: 26px; } ` +
                `preferencespage button:not(.flat):not(.suggested-action):not(.destructive-action):not(.gnomericks-timespin):not(.toggle) { background-image: ${isDark ? 'linear-gradient(to bottom, #444750 0%, #363941 52%, #2c2f36 100%)' : 'linear-gradient(to bottom, #ffffff 0%, #f2f4f7 52%, #e1e4e9 100%)'}; background-color: ${isDark ? '#363941' : '#f2f4f7'}; border: 1px solid alpha(#000000, 0.34); border-radius: 6px; box-shadow: inset 0 1px 0 alpha(#ffffff, ${isDark ? '0.14' : '0.88'}), 0 1px 1px alpha(#000000, 0.08); } ` +
                `preferencespage button:not(.flat):not(.suggested-action):not(.destructive-action):not(.gnomericks-timespin):not(.toggle):active { background-image: linear-gradient(to bottom, color-mix(in srgb, @window_bg_color 74%, #525763) 0%, color-mix(in srgb, @window_bg_color 84%, #6e7480) 100%); box-shadow: inset 0 1px 3px alpha(#000000, 0.30); } ` +
                `preferencespage box.gnomericks-timepill spinbutton.gnomericks-timespin > button:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.gnomericks-swatchbtn).down { border-radius: 6px 0 0 6px; border-right: none; margin: 0; background: none; background-color: transparent; background-image: none; } ` +
                `preferencespage box.gnomericks-timepill spinbutton.gnomericks-timespin > button:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.gnomericks-swatchbtn).up { border-radius: 0 6px 6px 0; border-right: none; margin: 0; background-color: transparent; border-left: none; background-image: linear-gradient(to bottom, alpha(currentColor, 0.22), alpha(currentColor, 0.22)); background-size: 1px 68%; background-position: left center; background-repeat: no-repeat; } ` +
                `button.pill, preferencespage button.pill:not(.flat):not(.suggested-action):not(.destructive-action) { border-radius: 13px; } ` +
                `button.circular:not(.flat):not(.suggested-action):not(.destructive-action) { border-radius: 6px; } ` +
                `preferencespage dropdown > button.toggle:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton), preferencespage dropdown > button.toggle:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):hover, preferencespage dropdown > button.toggle:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):checked { border-radius: 6px; padding: 2px 24px 2px 10px; min-height: 22px; border: 1px solid alpha(#000000, 0.36); box-shadow: inset 0 1px 0 alpha(#ffffff, ${isDark ? '0.14' : '0.88'}), 0 1px 1px alpha(#000000, 0.08); background-image: -gtk-scaled(url("file://${popupBase}.png"), url("file://${popupBase}@2.png")), ${isDark ? 'linear-gradient(to bottom, #444750 0%, #363941 52%, #2c2f36 100%)' : 'linear-gradient(to bottom, #ffffff 0%, #f2f4f7 52%, #e1e4e9 100%)'}; background-repeat: no-repeat, no-repeat; background-position: right center, center; background-size: 18px 15px, auto; } ` +
                `button.toggle:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton), togglebutton, menubutton > button:not(.flat) { background-color: ${isDark ? '#363941' : '#f2f4f7'}; background-image: ${isDark ? 'linear-gradient(to bottom, #444750 0%, #363941 52%, #2c2f36 100%)' : 'linear-gradient(to bottom, #ffffff 0%, #f2f4f7 52%, #e1e4e9 100%)'}; color: @window_fg_color; border: 1px solid alpha(#000000, 0.34); border-radius: 6px; box-shadow: inset 0 1px 0 alpha(#ffffff, ${isDark ? '0.14' : '0.88'}), 0 1px 1px alpha(#000000, 0.08); } ` +
                `.linked > button.toggle, .linked > togglebutton { border-radius: 0; border-left: none; border-right: none; margin: 0; background-image: linear-gradient(to bottom, alpha(#000000, 0.30), alpha(#000000, 0.30)), ${isDark ? 'linear-gradient(to bottom, #444750 0%, #363941 52%, #2c2f36 100%)' : 'linear-gradient(to bottom, #ffffff 0%, #f2f4f7 52%, #e1e4e9 100%)'}; background-size: 1px 76%, auto; background-position: left center, center; background-repeat: no-repeat, no-repeat; } ` +
                `.linked > button.toggle:first-child, .linked > togglebutton:first-child { border-top-left-radius: 6px; border-bottom-left-radius: 6px; border-left: 1px solid alpha(#000000, 0.34); background-image: ${isDark ? 'linear-gradient(to bottom, #444750 0%, #363941 52%, #2c2f36 100%)' : 'linear-gradient(to bottom, #ffffff 0%, #f2f4f7 52%, #e1e4e9 100%)'}; background-size: auto; background-position: center; } ` +
                `.linked > button.toggle:last-child, .linked > togglebutton:last-child { border-top-right-radius: 6px; border-bottom-right-radius: 6px; border-right: 1px solid alpha(#000000, 0.34); } ` +
                `button.toggle:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):checked, togglebutton:checked, .linked > button.toggle:checked, .linked > togglebutton:checked, .linked > button.toggle:first-child:checked, .linked > togglebutton:first-child:checked, .linked > button.toggle:last-child:checked, .linked > togglebutton:last-child:checked { background-image: ${isDark ? 'linear-gradient(to bottom, #24272e 0%, #2f333c 100%)' : 'linear-gradient(to bottom, #c6cbd4 0%, #dadfe6 100%)'}; background-color: ${isDark ? '#282b33' : '#ced3dc'}; background-size: auto; background-position: center; box-shadow: inset 0 1px 3px alpha(#000000, 0.45); border: 1px solid alpha(#000000, 0.48); } ` +
                `preferencespage button.toggle:checked { background-image: ${isDark ? 'linear-gradient(to bottom, #22252a 0%, #2d3138 100%)' : 'linear-gradient(to bottom, #c5cad3 0%, #dce0e6 100%)'}; box-shadow: inset 0 1px 3px alpha(#000000, 0.35); } ` +
                `preferencespage .linked > button:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.gnomericks-timespin):not(.gnomericks-swatchbtn) { border-radius: 0; border-left: none; border-right: none; margin: 0; background-image: linear-gradient(to bottom, alpha(#000000, 0.30), alpha(#000000, 0.30)), ${isDark ? 'linear-gradient(to bottom, #444750 0%, #363941 52%, #2c2f36 100%)' : 'linear-gradient(to bottom, #ffffff 0%, #f2f4f7 52%, #e1e4e9 100%)'}; background-size: 1px 76%, auto; background-position: left center, center; background-repeat: no-repeat, no-repeat; } ` +
                `preferencespage .linked > button:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.gnomericks-timespin):not(.gnomericks-swatchbtn):first-child { border-top-left-radius: 6px; border-bottom-left-radius: 6px; border-left: 1px solid alpha(#000000, 0.34); background-image: ${isDark ? 'linear-gradient(to bottom, #444750 0%, #363941 52%, #2c2f36 100%)' : 'linear-gradient(to bottom, #ffffff 0%, #f2f4f7 52%, #e1e4e9 100%)'}; background-size: auto; background-position: center; } ` +
                `preferencespage .linked > button:not(.flat):not(.suggested-action):not(.destructive-action):not(.close):not(.minimize):not(.maximize):not(.titlebutton):not(.accent-button):not(.background-preview-button):not(.gnomericks-timespin):not(.gnomericks-swatchbtn):last-child { border-top-right-radius: 6px; border-bottom-right-radius: 6px; border-right: 1px solid alpha(#000000, 0.34); } ` +
                `preferencespage spinbutton:not(.vertical):not(.gnomericks-timespin) { background-image: none; background-color: ${isDark ? '#25282e' : '#ffffff'}; color: @window_fg_color; border: 1px solid alpha(#000000, 0.34); border-radius: 6px; box-shadow: inset 0 1px 2px alpha(#000000, ${isDark ? '0.32' : '0.14'}); border-spacing: 0; padding: 0; } ` +
                `preferencespage spinbutton:not(.vertical):not(.gnomericks-timespin) > text { background: none; background-image: none; background-color: transparent; border: none; box-shadow: none; margin: 0; padding-left: 8px; padding-right: 8px; } ` +
                `preferencespage spinbutton:not(.vertical):not(.gnomericks-timespin) > button.image-button.down, preferencespage row.spin spinbutton:not(.vertical) > button.image-button.down { border-radius: 0; border-top: none; border-bottom: none; border-right: none; border-left: 1px solid alpha(#000000, 0.30); margin: 0; background-image: ${isDark ? 'linear-gradient(to bottom, #444750 0%, #363941 52%, #2c2f36 100%)' : 'linear-gradient(to bottom, #ffffff 0%, #f2f4f7 52%, #e1e4e9 100%)'}; } ` +
                `preferencespage spinbutton:not(.vertical):not(.gnomericks-timespin) > button.image-button.up, preferencespage row.spin spinbutton:not(.vertical) > button.image-button.up { border-radius: 0 5px 5px 0; border-top: none; border-bottom: none; border-right: none; border-left: 1px solid alpha(#000000, 0.30); margin: 0; background-image: ${isDark ? 'linear-gradient(to bottom, #444750 0%, #363941 52%, #2c2f36 100%)' : 'linear-gradient(to bottom, #ffffff 0%, #f2f4f7 52%, #e1e4e9 100%)'}; } ` +
                `windowcontrols button.close, windowcontrols button.minimize, windowcontrols button.maximize { border: none; border-radius: 999px; background-color: transparent; box-shadow: none; min-width: 21px; min-height: 22px; background-size: 22px 22px; background-repeat: no-repeat; background-position: center; padding: 0; margin: 0; } ` +
                `windowcontrols button.close { background-image: -gtk-scaled(url("file://${this.path}/icons/titlebuttons/button-close.png"), url("file://${this.path}/icons/titlebuttons/button-close@2.png")); } ` +
                `windowcontrols button.close:hover { background-image: -gtk-scaled(url("file://${this.path}/icons/titlebuttons/button-close-hover.png"), url("file://${this.path}/icons/titlebuttons/button-close-hover@2.png")); } ` +
                `windowcontrols button.close:backdrop { background-image: -gtk-scaled(url("file://${this.path}/icons/titlebuttons/button-close-backdrop.png"), url("file://${this.path}/icons/titlebuttons/button-close-backdrop@2.png")); } ` +
                `checkbutton > radio, radiobutton > radio { -gtk-icon-source: none; background-color: transparent; background-image: -gtk-scaled(url("file://${radioUBase}.png"), url("file://${radioUBase}@2.png")); background-repeat: no-repeat; background-position: center; background-size: 19px 19px; border: none; box-shadow: none; padding: 0; min-width: 19px; min-height: 19px; } ` +
                `checkbutton:checked > radio, radiobutton:checked > radio { -gtk-icon-source: none; background-color: transparent; background-image: -gtk-scaled(url("file://${radioCBase}.png"), url("file://${radioCBase}@2.png")); background-repeat: no-repeat; background-position: center; background-size: 19px 19px; border: none; box-shadow: none; } ` +
                `switch, switch > slider { outline: none; } switch > image { opacity: 0; color: transparent; } ` +
                `switch { border-radius: 14px; border: 1px solid alpha(#000000, 0.26); box-shadow: none; } ` +
                `switch:checked { background-image: linear-gradient(to bottom, color-mix(in srgb, @accent_bg_color 48%, #ffffff) 0%, @accent_bg_color 56%, color-mix(in srgb, @accent_bg_color 84%, #000000) 100%); background-color: @accent_bg_color; border-color: color-mix(in srgb, @accent_bg_color 74%, #000000); box-shadow: none; } ` +
                `switch > slider { background-color: transparent; background-image: -gtk-scaled(url("file://${swKnobBase}.png"), url("file://${swKnobBase}@2.png")); background-repeat: no-repeat; background-position: center; background-size: 22px 22px; border: none; box-shadow: none; min-width: 22px; min-height: 22px; } headerbar button.circular:not(.close):not(.minimize):not(.maximize), preferencespage button.circular { border-radius: 6px; } levelbar block.filled { background-image: linear-gradient(to bottom, color-mix(in srgb, @accent_bg_color 62%, #ffffff), @accent_bg_color); background-color: @accent_bg_color; border-color: color-mix(in srgb, @accent_bg_color 76%, #000000); } button:focus-visible { outline: none; }`,
                -1
            );
        };
        const applyCheckCss = () => {
            syncPrefsControls();
            try { Gtk.StyleContext.remove_provider_for_display(window.get_display(), checkCss); } catch (_e) {}
            Gtk.StyleContext.add_provider_for_display(window.get_display(), checkCss, Gtk.STYLE_PROVIDER_PRIORITY_USER + 2);
            const curAcc = ifaceSettings.get_string('accent-color') || 'blue';
            for (const k of ACCENT_NAMES) window.remove_css_class(`gnomericks-acc-${k}`);
            window.add_css_class(`gnomericks-acc-${curAcc}`);
        };
        applyCheckCss();
        const darkSigGlobal = styleMgr.connect('notify::dark', applyCheckCss);
        let accSigGlobal = 0;
        try { accSigGlobal = ifaceSettings.connect('changed::accent-color', applyCheckCss); } catch (_e) {}
        window.connect('close-request', () => {
            styleMgr.disconnect(darkSigGlobal);
            if (accSigGlobal) ifaceSettings.disconnect(accSigGlobal);
            return false;
        });

        const makeOsxCheckButton = (keyName) => {
            const btn = new Gtk.CheckButton({valign: Gtk.Align.CENTER, css_classes: ['gnomericks-osxcheck']});
            settings.bind(keyName, btn, 'active', Gio.SettingsBindFlags.DEFAULT);
            const area = new Gtk.DrawingArea({content_width: 20, content_height: 20, valign: Gtk.Align.CENTER});
            const roundRect = (cr, x, y, w, h, r) => {
                const rad = Math.PI / 180;
                cr.newSubPath();
                cr.arc(x + w - r, y + r, r, -90 * rad, 0);
                cr.arc(x + w - r, y + h - r, r, 0, 90 * rad);
                cr.arc(x + r, y + h - r, r, 90 * rad, 180 * rad);
                cr.arc(x + r, y + r, r, 180 * rad, 270 * rad);
                cr.closePath();
            };
            area.set_draw_func((_a, cr) => {
                const isDark = styleMgr.dark;
                const pal = getAccentPal();
                const active = btn.get_active();
                const focused = (btn.get_state_flags() & Gtk.StateFlags.FOCUS_VISIBLE) !== 0;
                const x = 2.0, y = 3.0, bw = 14.5, bh = 14.5, r = 3.5;

                if (focused) {
                    roundRect(cr, x - 1.0, y - 1.0, bw + 2.0, bh + 2.0, r + 1.0);
                    cr.setLineWidth(2.0);
                    cr.setSourceRGBA(pal.start[0], pal.start[1], pal.start[2], 0.55);
                    cr.stroke();
                }

                roundRect(cr, x, y, bw, bh, r);
                const grad = new Cairo.LinearGradient(0, y, 0, y + bh);
                if (active) {
                    const top = isDark ? mixWhite(pal.start, 0.24) : mixWhite(pal.start, 0.48);
                    const bot = isDark ? mixWhite(pal.end, 0.10) : mixWhite(pal.end, 0.28);
                    grad.addColorStopRGBA(0, top[0], top[1], top[2], 1.0);
                    grad.addColorStopRGBA(1, bot[0], bot[1], bot[2], 1.0);
                } else if (isDark) {
                    grad.addColorStopRGBA(0, 0.23, 0.24, 0.27, 1.0);
                    grad.addColorStopRGBA(1, 0.16, 0.17, 0.19, 1.0);
                } else {
                    grad.addColorStopRGBA(0, 1.0, 1.0, 1.0, 1.0);
                    grad.addColorStopRGBA(1, 0.89, 0.90, 0.92, 1.0);
                }
                cr.setSource(grad);
                cr.fillPreserve();

                cr.setLineWidth(1.0);
                if (active)
                    cr.setSourceRGBA(isDark ? 0.08 : pal.border[0], isDark ? 0.09 : pal.border[1], isDark ? 0.10 : pal.border[2], 1.0);
                else
                    cr.setSourceRGBA(isDark ? 0.09 : 0.56, isDark ? 0.10 : 0.58, isDark ? 0.11 : 0.62, 1.0);
                cr.stroke();

                if (active) {
                    cr.setLineCap(Cairo.LineCap.ROUND);
                    cr.setLineJoin(Cairo.LineJoin.ROUND);
                    cr.setLineWidth(2.2);
                    cr.setSourceRGBA(1, 1, 1, 0.58);
                    cr.moveTo(5.2, 11.2); cr.lineTo(8.4, 14.6); cr.lineTo(18.0, 2.4);
                    cr.stroke();
                    cr.setSourceRGBA(0.08, 0.09, 0.11, 1.0);
                    cr.moveTo(5.2, 10.4); cr.lineTo(8.4, 13.8); cr.lineTo(18.0, 1.6);
                    cr.stroke();
                }
            });
            btn.set_child(area);
            btn.connect('state-flags-changed', () => area.queue_draw());
            const tId = btn.connect('toggled', () => area.queue_draw());
            const dId = styleMgr.connect('notify::dark', () => area.queue_draw());
            let aId = 0;
            try { aId = ifaceSettings.connect('changed::accent-color', () => area.queue_draw()); } catch (_e) {}
            btn.connect('destroy', () => {
                btn.disconnect(tId);
                styleMgr.disconnect(dId);
                if (aId) ifaceSettings.disconnect(aId);
            });
            return btn;
        };

        const makeSubPrefix = (iconName) => new Gtk.Image({
            icon_name: iconName,
            margin_start: 10,
            css_classes: ['dim-label'],
        });

        const openInfoDialog = () => {
            const dlg = new Adw.Dialog({title: 'About Gnomericks', content_width: 450, content_height: 220});
            const toolbarView = new Adw.ToolbarView();
            toolbarView.add_top_bar(new Adw.HeaderBar());

            const contentBox = new Gtk.Box({
                orientation: Gtk.Orientation.HORIZONTAL,
                spacing: 18,
                margin_top: 16,
                margin_bottom: 22,
                margin_start: 24,
                margin_end: 24,
                valign: Gtk.Align.CENTER,
            });
            contentBox.append(new Gtk.Image({icon_name: 'desktop-symbolic', pixel_size: 64, valign: Gtk.Align.CENTER}));

            const textBox = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 6, valign: Gtk.Align.CENTER, hexpand: true});
            textBox.append(new Gtk.Label({label: 'GNOMERICKS', xalign: 0, css_classes: ['gnomericks-hero-title']}));
            textBox.append(new Gtk.Label({
                label: 'Classic OS X Mavericks look and feel crafted cleanly for modern GNOME — without heavy theme hacks.',
                xalign: 0,
                wrap: true,
                css_classes: ['dim-label', 'gnomericks-hero-desc'],
            }));
            textBox.append(new Gtk.Label({
                label: `Version ${extVersion}  •  Created by Leonid`,
                xalign: 0,
                margin_top: 4,
                css_classes: ['gnomericks-hero-meta'],
            }));
            contentBox.append(textBox);

            toolbarView.set_content(contentBox);
            dlg.set_child(toolbarView);
            dlg.present(window);
        };

        const buildDebugPage = () => {
            const dbgPage = new Adw.PreferencesPage();

            const quickGroup = new Adw.PreferencesGroup({
                title: 'Live Theme & Accent Tester',
                description: 'Switch color scheme and system accent color on the fly to inspect every widget state.',
            });
            dbgPage.add(quickGroup);

            const modeRow = new Adw.ActionRow({title: 'Color Scheme'});
            const modeBox = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 6, valign: Gtk.Align.CENTER});
            const lightBtn = new Gtk.Button({label: 'Light', css_classes: ['pill', 'gnomericks-subbtn']});
            const darkBtn = new Gtk.Button({label: 'Dark', css_classes: ['pill', 'gnomericks-subbtn']});
            lightBtn.connect('clicked', () => { try { ifaceSettings.set_string('color-scheme', 'default'); } catch (_e) {} });
            darkBtn.connect('clicked', () => { try { ifaceSettings.set_string('color-scheme', 'prefer-dark'); } catch (_e) {} });
            modeBox.append(lightBtn);
            modeBox.append(darkBtn);
            modeRow.add_suffix(modeBox);
            quickGroup.add(modeRow);

            const accRow = new Adw.ActionRow({title: 'System Accent'});
            const accFlow = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 6, valign: Gtk.Align.CENTER});
            for (const accName of ACCENT_NAMES) {
                const label = accName.charAt(0).toUpperCase() + accName.slice(1);
                const sw = new Gtk.DrawingArea({content_width: 18, content_height: 18, halign: Gtk.Align.CENTER, valign: Gtk.Align.CENTER});
                const hex = ACCENT_SWATCH[accName] || ACCENT_SWATCH.blue;
                const r = parseInt(hex.slice(1, 3), 16) / 255;
                const g = parseInt(hex.slice(3, 5), 16) / 255;
                const bl = parseInt(hex.slice(5, 7), 16) / 255;
                sw.set_draw_func((_a, cr) => {
                    cr.arc(9, 9, 7.5, 0, Math.PI * 2);
                    cr.setSourceRGBA(r, g, bl, 1.0);
                    cr.fillPreserve();
                    cr.setLineWidth(1.0);
                    cr.setSourceRGBA(0, 0, 0, 0.28);
                    cr.stroke();
                });
                const b = new Gtk.Button({
                    child: sw,
                    tooltip_text: label,
                    halign: Gtk.Align.CENTER,
                    valign: Gtk.Align.CENTER,
                    css_classes: ['flat', 'circular', 'gnomericks-swatchbtn'],
                });
                b.connect('clicked', () => { try { ifaceSettings.set_string('accent-color', accName); } catch (_e) {} });
                accFlow.append(b);
            }
            accRow.add_suffix(accFlow);
            quickGroup.add(accRow);

            const btnGroup = new Adw.PreferencesGroup({title: 'Buttons'});
            dbgPage.add(btnGroup);

            const btnRow1 = new Adw.ActionRow({title: 'Standard & Semantic'});
            const bBox1 = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 8, valign: Gtk.Align.CENTER});
            bBox1.append(new Gtk.Button({label: 'Default'}));
            bBox1.append(new Gtk.Button({label: 'Suggested', css_classes: ['suggested-action']}));
            bBox1.append(new Gtk.Button({label: 'Destructive', css_classes: ['destructive-action']}));
            bBox1.append(new Gtk.Button({label: 'Disabled', sensitive: false}));
            btnRow1.add_suffix(bBox1);
            btnGroup.add(btnRow1);

            const btnRow2 = new Adw.ActionRow({title: 'Flat, Pill, Circular & Toggle'});
            const bBox2 = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 8, valign: Gtk.Align.CENTER});
            bBox2.append(new Gtk.Button({label: 'Flat', css_classes: ['flat']}));
            bBox2.append(new Gtk.Button({label: 'Pill', css_classes: ['pill']}));
            bBox2.append(new Gtk.Button({icon_name: 'emblem-favorite-symbolic', css_classes: ['circular']}));
            bBox2.append(new Gtk.ToggleButton({label: 'Toggle', active: true}));
            btnRow2.add_suffix(bBox2);
            btnGroup.add(btnRow2);

            const btnRow3 = new Adw.ActionRow({title: 'Linked Group & Toast'});
            const bBox3 = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 8, valign: Gtk.Align.CENTER});
            const linked = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, css_classes: ['linked']});
            linked.append(new Gtk.Button({label: 'Left'}));
            linked.append(new Gtk.Button({label: 'Center'}));
            linked.append(new Gtk.Button({label: 'Right'}));
            const toastBtn = new Gtk.Button({label: 'Show Toast'});
            toastBtn.connect('clicked', () => window.add_toast?.(new Adw.Toast({title: 'Sample Gnomericks Toast', timeout: 2})));
            bBox3.append(linked);
            bBox3.append(toastBtn);
            btnRow3.add_suffix(bBox3);
            btnGroup.add(btnRow3);

            const selGroup = new Adw.PreferencesGroup({title: 'Checkboxes, Radios & Switches'});
            dbgPage.add(selGroup);

            const chkRow = new Adw.ActionRow({title: 'OS X Checkboxes (Unchecked / Checked / Disabled)'});
            const chkBox = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 14, valign: Gtk.Align.CENTER});
            const makeDemoCheck = (initActive, sens) => {
                const cb = new Gtk.CheckButton({active: initActive, sensitive: sens, valign: Gtk.Align.CENTER, css_classes: ['gnomericks-osxcheck']});
                const ar = new Gtk.DrawingArea({content_width: 19, content_height: 19, valign: Gtk.Align.CENTER});
                ar.set_draw_func((_a, cr) => {
                    const isDark = styleMgr.dark;
                    const pal = getAccentPal();
                    const active = cb.get_active();
                    const x = 1.0, y = 3.0, bw = 15.0, bh = 15.0, r = 3.5, rad = Math.PI / 180;
                    cr.newSubPath();
                    cr.arc(x + bw - r, y + r, r, -90 * rad, 0);
                    cr.arc(x + bw - r, y + bh - r, r, 0, 90 * rad);
                    cr.arc(x + r, y + bh - r, r, 90 * rad, 180 * rad);
                    cr.arc(x + r, y + r, r, 180 * rad, 270 * rad);
                    cr.closePath();
                    const grad = new Cairo.LinearGradient(0, y, 0, y + bh);
                    if (active) {
                        const top = isDark ? mixWhite(pal.start, 0.24) : mixWhite(pal.start, 0.48);
                        const bot = isDark ? mixWhite(pal.end, 0.10) : mixWhite(pal.end, 0.28);
                        grad.addColorStopRGBA(0, top.at(0), top.at(1), top.at(2), 1.0);
                        grad.addColorStopRGBA(1, bot.at(0), bot.at(1), bot.at(2), 1.0);
                    } else if (isDark) {
                        grad.addColorStopRGBA(0, 0.23, 0.24, 0.27, 1.0);
                        grad.addColorStopRGBA(1, 0.16, 0.17, 0.19, 1.0);
                    } else {
                        grad.addColorStopRGBA(0, 1.0, 1.0, 1.0, 1.0);
                        grad.addColorStopRGBA(1, 0.89, 0.90, 0.92, 1.0);
                    }
                    cr.setSource(grad);
                    cr.fillPreserve();
                    cr.setLineWidth(1.0);
                    if (active) cr.setSourceRGBA(isDark ? 0.08 : pal.border.at(0), isDark ? 0.09 : pal.border.at(1), isDark ? 0.10 : pal.border.at(2), 1.0);
                    else cr.setSourceRGBA(isDark ? 0.09 : 0.56, isDark ? 0.10 : 0.58, isDark ? 0.11 : 0.62, 1.0);
                    cr.stroke();
                    if (active) {
                        cr.setLineCap(Cairo.LineCap.ROUND);
                        cr.setLineJoin(Cairo.LineJoin.ROUND);
                        cr.setLineWidth(2.3);
                        cr.setSourceRGBA(1, 1, 1, 0.58);
                        cr.moveTo(4.4, 11.4); cr.lineTo(7.6, 14.8); cr.lineTo(17.6, 2.4); cr.stroke();
                        cr.setSourceRGBA(0.08, 0.09, 0.11, 1.0);
                        cr.moveTo(4.4, 10.6); cr.lineTo(7.6, 14.0); cr.lineTo(17.6, 1.6); cr.stroke();
                    }
                });
                cb.set_child(ar);
                cb.connect('toggled', () => ar.queue_draw());
                styleMgr.connect('notify::dark', () => ar.queue_draw());
                try { ifaceSettings.connect('changed::accent-color', () => ar.queue_draw()); } catch (_e) {}
                return cb;
            };
            chkBox.append(makeDemoCheck(false, true));
            chkBox.append(makeDemoCheck(true, true));
            chkBox.append(makeDemoCheck(true, false));
            chkRow.add_suffix(chkBox);
            selGroup.add(chkRow);

            const radRow = new Adw.ActionRow({title: 'Radio Buttons & Switches'});
            const radBox = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 12, valign: Gtk.Align.CENTER});
            const r1 = new Gtk.CheckButton({active: true, valign: Gtk.Align.CENTER});
            const r2 = new Gtk.CheckButton({group: r1, valign: Gtk.Align.CENTER});
            const swOn = new Gtk.Switch({active: true, valign: Gtk.Align.CENTER});
            const swOff = new Gtk.Switch({active: false, valign: Gtk.Align.CENTER});
            radBox.append(r1);
            radBox.append(r2);
            radBox.append(swOn);
            radBox.append(swOff);
            radRow.add_suffix(radBox);
            selGroup.add(radRow);

            const rangeGroup = new Adw.PreferencesGroup({title: 'Sliders, Progress & Indicators'});
            dbgPage.add(rangeGroup);

            const slRow = new Adw.ActionRow({title: 'OS X Shield Slider'});
            const slAdj = new Gtk.Adjustment({lower: 0, upper: 100, step_increment: 1, value: 55});
            slRow.add_suffix(new Gtk.Scale({
                orientation: Gtk.Orientation.HORIZONTAL,
                adjustment: slAdj,
                digits: 0,
                draw_value: true,
                value_pos: Gtk.PositionType.LEFT,
                width_request: 230,
                valign: Gtk.Align.CENTER,
            }));
            rangeGroup.add(slRow);

            const prRow = new Adw.ActionRow({title: 'Progress Bar, Level Bar & Spinner'});
            const prBox = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 12, valign: Gtk.Align.CENTER});
            prBox.append(new Gtk.ProgressBar({fraction: 0.65, width_request: 130, valign: Gtk.Align.CENTER}));
            prBox.append(new Gtk.LevelBar({value: 0.72, width_request: 90, valign: Gtk.Align.CENTER}));
            prBox.append(new Gtk.Spinner({spinning: true, valign: Gtk.Align.CENTER}));
            prRow.add_suffix(prBox);
            rangeGroup.add(prRow);

            const inGroup = new Adw.PreferencesGroup({title: 'Entries, SpinButton & ComboRow'});
            dbgPage.add(inGroup);

            const entRow = new Adw.ActionRow({title: 'Text, Password & Search Entries'});
            const entBox = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 6, valign: Gtk.Align.CENTER});
            entBox.append(new Gtk.Entry({text: 'Sample', width_chars: 10}));
            entBox.append(new Gtk.PasswordEntry({text: 'secret', width_chars: 10}));
            entBox.append(new Gtk.SearchEntry({placeholder_text: 'Search…', width_chars: 10}));
            entRow.add_suffix(entBox);
            inGroup.add(entRow);

            const spinRow = new Adw.ActionRow({title: 'Numeric SpinButton'});
            const spAdj = new Gtk.Adjustment({lower: 0, upper: 999, step_increment: 1, value: 42});
            spinRow.add_suffix(new Gtk.SpinButton({adjustment: spAdj, valign: Gtk.Align.CENTER}));
            inGroup.add(spinRow);

            const ddModel = new Gtk.StringList();
            ddModel.append('Option One');
            ddModel.append('Option Two');
            ddModel.append('Option Three');
            inGroup.add(new Adw.ComboRow({title: 'ComboRow Selection', model: ddModel}));

            const markSlRow = new Adw.ActionRow({title: 'Slider with Tick Marks (like Dash to Dock)'});
            const markAdj = new Gtk.Adjustment({lower: 32, upper: 128, step_increment: 1, value: 64});
            const markScale = new Gtk.Scale({
                orientation: Gtk.Orientation.HORIZONTAL,
                adjustment: markAdj,
                digits: 0,
                draw_value: true,
                value_pos: Gtk.PositionType.RIGHT,
                width_request: 230,
                valign: Gtk.Align.CENTER,
            });
            for (const m of new Array(48, 64, 96, 128))
                markScale.add_mark(m, Gtk.PositionType.TOP, String(m));
            markSlRow.add_suffix(markScale);
            rangeGroup.add(markSlRow);

            const advGroup = new Adw.PreferencesGroup({title: 'Adwaita Rows, Popovers & Calendar'});
            dbgPage.add(advGroup);

            const menuModel = new Gio.Menu();
            menuModel.append('First Action', 'app.none1');
            menuModel.append('Second Action', 'app.none2');
            const sec = new Gio.Menu();
            sec.append('Separated Item', 'app.none3');
            menuModel.append_section(null, sec);

            const popRow = new Adw.ActionRow({title: 'Popover Menu & Badges'});
            const popBox = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 8, valign: Gtk.Align.CENTER});
            popBox.append(new Gtk.Label({label: 'Badge', css_classes: ['accent', 'heading']}));
            popBox.append(new Gtk.MenuButton({label: 'Open Menu', menu_model: menuModel, valign: Gtk.Align.CENTER}));
            popRow.add_suffix(popBox);
            advGroup.add(popRow);

            advGroup.add(new Adw.EntryRow({title: 'Adw EntryRow', text: 'Editable value'}));
            advGroup.add(new Adw.PasswordEntryRow({title: 'Adw PasswordEntryRow', text: 'hunter2'}));
            advGroup.add(new Adw.SpinRow({
                title: 'Adw SpinRow',
                adjustment: new Gtk.Adjustment({lower: 0, upper: 100, step_increment: 5, value: 35}),
            }));

            const expRow = new Adw.ExpanderRow({
                title: 'Expandable Group Row',
                subtitle: 'Click to inspect nested sub-rows',
                expanded: true,
            });
            expRow.add_row(new Adw.SwitchRow({title: 'Nested Switch Row', active: true}));
            expRow.add_row(new Adw.ActionRow({title: 'Nested Action Row', subtitle: 'Secondary description text'}));
            advGroup.add(expRow);

            const calRow = new Adw.ActionRow({title: 'Calendar Widget'});
            const calFrame = new Gtk.Frame({child: new Gtk.Calendar(), margin_top: 8, margin_bottom: 8});
            calRow.add_suffix(calFrame);
            advGroup.add(calRow);

            const miscGroup = new Adw.PreferencesGroup({title: 'Dropdowns, Tabs & Navigation'});
            dbgPage.add(miscGroup);

            const ddModel2 = new Gtk.StringList();
            for (const o of ['Option A', 'Option B', 'Option C'])
                ddModel2.append(o);
            const ddRow = new Adw.ActionRow({title: 'DropDown'});
            ddRow.add_suffix(new Gtk.DropDown({model: ddModel2, valign: Gtk.Align.CENTER}));
            miscGroup.add(ddRow);

            const colorFontRow = new Adw.ActionRow({title: 'Color & Font Buttons'});
            const cfBox = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 8, valign: Gtk.Align.CENTER});
            cfBox.append(new Gtk.ColorButton());
            cfBox.append(new Gtk.FontButton());
            colorFontRow.add_suffix(cfBox);
            miscGroup.add(colorFontRow);

            const tabRow = new Adw.ActionRow({title: 'Tabs (Adw.TabView)'});
            const tabView = new Adw.TabView();
            const tabBar = new Adw.TabBar({view: tabView});
            const page1 = tabView.append(new Gtk.Label({label: 'First tab content', margin_top: 14, margin_bottom: 14, margin_start: 14, margin_end: 14}));
            page1.title = 'Tab One';
            const page2 = tabView.append(new Gtk.Label({label: 'Second tab content', margin_top: 14, margin_bottom: 14, margin_start: 14, margin_end: 14}));
            page2.title = 'Tab Two';
            const tabBox = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 8});
            tabBox.append(tabBar);
            tabBox.append(tabView);
            tabRow.add_suffix(tabBox);
            miscGroup.add(tabRow);

            const fbGroup = new Adw.PreferencesGroup({title: 'Feedback & Status'});
            dbgPage.add(fbGroup);
            const banner = new Adw.Banner({title: 'Sample Banner', button_label: 'Dismiss', revealed: true});
            banner.connect('button-clicked', () => { banner.revealed = false; });
            fbGroup.add(banner);
            const statusPage = new Adw.StatusPage({
                title: 'Sample Status Page',
                description: 'Used for empty, loading, or error states',
                icon_name: 'dialog-information-symbolic',
            });
            fbGroup.add(statusPage);

            const palGroup = new Adw.PreferencesGroup({title: 'Theme Color Palette (Light vs Dark)', description: 'Reference color tokens & button gradients used across Gnomericks.'});
            const paletteItems = [
                ['Window Background', '#ededed', '#222428', '@window_bg_color'],
                ['Card / Group Surface', '#ffffff', '#2c2f36', '@card_bg_color'],
                ['HeaderBar Gradient (Active)', '#d8dbe0 / #b4b9c2', '#3a3f4b / #272b33', 'headerbar'],
                ['HeaderBar Gradient (Backdrop)', '#e6e8ec / #d2d5dc', '#30343d / #252830', 'headerbar:backdrop'],
                ['Button Gradient (Normal)', '#ffffff / #f2f4f7 / #e1e4e9', '#444750 / #363941 / #2c2f36', 'button'],
                ['Button Gradient (Pressed)', '#b8bec8 / #cfd4dc', '#242830 / #323640', 'button:active'],
                ['Toggle Button (Checked)', '#c6cbd4 / #dadfe6', '#24272e / #2f333c', 'togglebutton:checked'],
                ['Accent Selection Gradient', '#6aa6eb / #3584e4', '#5c9ce6 / #3584e4', '*:selected'],
                ['Switch Checked Gradient', '#78b4f2 / #3584e4 / #2667b8', '#6aa6eb / #3584e4 / #245fa8', 'switch:checked'],
                ['Recessed Field / PathBar', '#d5d8de / #eef0f3', '#1c1e22 / #282b30', '.path-bar / entry'],
                ['Primary Text', '#24272c', '#e8eaee', '@window_fg_color'],
                ['Secondary Text', '#686d76', '#9aa0ab', 'dim-label'],
                ['Border / Divider', '#a6abb4', '#14161a', 'alpha(#000, 0.36)'],
            ];
            const parseHex = (h) => { const c = h.trim(); return [parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255]; };
            const makeSwatch = (hexStr) => {
                const stops = hexStr.split('/').map(parseHex);
                const da = new Gtk.DrawingArea({content_width: 28, content_height: 24, valign: Gtk.Align.CENTER});
                da.set_draw_func((_a, cr) => {
                    if (stops.length === 1) {
                        const c0 = stops.at(0); cr.setSourceRGB(c0.at(0), c0.at(1), c0.at(2));
                    } else {
                        const g = new Cairo.LinearGradient(0, 1, 0, 23);
                        stops.forEach((rgb, idx) => g.addColorStopRGB(idx / (stops.length - 1), rgb.at(0), rgb.at(1), rgb.at(2)));
                        cr.setSource(g);
                    }
                    cr.rectangle(1, 1, 26, 22); cr.fillPreserve();
                    cr.setLineWidth(1); cr.setSourceRGBA(0, 0, 0, 0.35); cr.stroke();
                });
                return da;
            };
            for (const [name, lHex, dHex, token] of paletteItems) {
                const row = new Adw.ActionRow({title: name, subtitle: `${token}   •   Light: ${lHex}   •   Dark: ${dHex}`});
                const swBox = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 6, valign: Gtk.Align.CENTER});
                swBox.append(makeSwatch(lHex)); swBox.append(makeSwatch(dHex));
                row.add_suffix(swBox);
                palGroup.add(row);
            }
            const palPage = new Adw.PreferencesPage();
            palPage.add(palGroup);
            const subStack = new Gtk.Stack({transition_type: Gtk.StackTransitionType.CROSSFADE});
            subStack.add_named(dbgPage, 'widgets');
            subStack.add_named(palPage, 'palette');
            const bar = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, halign: Gtk.Align.CENTER, margin_top: 10, margin_bottom: 4, css_classes: ['linked']});
            const bW = new Gtk.ToggleButton({label: 'Widgets', active: true});
            const bP = new Gtk.ToggleButton({label: 'Color Palette', group: bW});
            bW.connect('toggled', () => { if (bW.get_active()) subStack.set_visible_child_name('widgets'); });
            bP.connect('toggled', () => { if (bP.get_active()) subStack.set_visible_child_name('palette'); });
            bar.append(bW); bar.append(bP);
            const outer = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, vexpand: true});
            outer.append(bar); outer.append(subStack);
            return outer;
        };
        const attachInfoButton = (widget) => {
            if (!widget)
                return false;

        const openDebugDialog = () => {
            const dlg = new Adw.Dialog({title: 'Theme Visual Debug', content_width: 640, content_height: 640});
            const tv = new Adw.ToolbarView();
            tv.add_top_bar(new Adw.HeaderBar());
            tv.set_content(buildDebugPage());
            dlg.set_child(tv);
            dlg.present(window);
        };

            if (widget instanceof Adw.HeaderBar) {
                widget.set_title_widget(new Adw.WindowTitle({title: 'Gnomericks'}));
                const infoBtn = new Gtk.Button({icon_name: 'dialog-information-symbolic', tooltip_text: 'About Gnomericks', css_classes: ['circular']});
                infoBtn.connect('clicked', openInfoDialog);
                const debugBtn = new Gtk.Button({icon_name: 'applications-engineering-symbolic', tooltip_text: 'Theme Visual Debug', css_classes: ['circular']});
                debugBtn.connect('clicked', openDebugDialog);
                widget.pack_end(infoBtn);
                widget.pack_end(debugBtn);
                return true;
            }
            let child = widget.get_first_child?.();
            while (child) {
                if (attachInfoButton(child))
                    return true;
                child = child.get_next_sibling?.();
            }
            return false;
        };
        const forceBottomTabs = (widget) => {
            if (!widget)
                return;
            if (widget instanceof Adw.ViewSwitcherBar) {
                widget.reveal = true;
                if (!widget._gnomericksBottomLock) {
                    widget._gnomericksBottomLock = widget.connect('notify::reveal', () => {
                        if (!widget.reveal)
                            widget.reveal = true;
                    });
                }
            } else if (widget instanceof Adw.ViewSwitcherTitle) {
                widget.view_switcher_enabled = false;
                if (!widget._gnomericksTitleLock) {
                    widget._gnomericksTitleLock = widget.connect('notify::view-switcher-enabled', () => {
                        if (widget.view_switcher_enabled)
                            widget.view_switcher_enabled = false;
                    });
                }
            }
            let child = widget.get_first_child?.();
            while (child) {
                forceBottomTabs(child);
                child = child.get_next_sibling?.();
            }
        };
        GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            // attachInfoButton disabled (now on home grid)
            // forceBottomTabs disabled for OS X System Preferences layout
            return GLib.SOURCE_REMOVE;
        });

        // 1. OVERVIEW TAB (How It Works + Multi-Distro Dependencies)
        const overviewPage = new Adw.PreferencesPage({
            title: 'Overview',
            icon_name: 'go-home-symbolic',
        });
        // overviewPage mounted into OS X stack

        const howGroup = new Adw.PreferencesGroup({
            title: 'How It Works',
            description: 'Everything runs natively inside GNOME Shell and generates lightweight CSS stylesheets on the fly.',
        });
        overviewPage.add(howGroup);

        const addInfoRow = (title, subtitle, iconName) => {
            const row = new Adw.ActionRow({title, subtitle});
            row.add_prefix(new Gtk.Image({icon_name: iconName}));
            howGroup.add(row);
        };
        addInfoRow(
            'Top Bar and System Menus',
            'Styles the panel, popovers, notifications, and OSD volume or brightness indicators in Solid, Acrylic, or Transparent mode.',
            'focus-top-bar-symbolic'
        );
        addInfoRow(
            'Apps and Traffic-Light Buttons',
            'Applies metallic toolbars, glossy accent controls, and classic red-yellow-green window buttons to GTK3, GTK4, and Flatpak apps.',
            'application-x-executable-symbolic'
        );
        addInfoRow(
            '3D Glass Dock',
            'Pairs with Dash to Dock to render a reflective 3D glass shelf with crisp running indicator lights.',
            'user-desktop-symbolic'
        );
        addInfoRow(
            'Zero-Overhead Schedule',
            'Uses a single exact alarm (plus wake-from-sleep detection) to switch Light and Dark themes automatically without background polling.',
            'alarm-symbolic'
        );

        const distroInfo = detectDistroPkgManager();
        const pkgMgrLabel = distroInfo.manager ? `${distroInfo.distro} (${distroInfo.manager})` : distroInfo.distro;
        const dtdCmd = distroInfo.cmdPrefix
            ? `${distroInfo.cmdPrefix} ${distroInfo.pkgs.dashToDock}`
            : `Install package: ${distroInfo.pkgs.dashToDock}`;
        const dconfCmd = distroInfo.cmdPrefix
            ? `${distroInfo.cmdPrefix} ${distroInfo.pkgs.dconf}`
            : `Install package: ${distroInfo.pkgs.dconf}`;
        const allCmd = distroInfo.cmdPrefix
            ? `${distroInfo.cmdPrefix} ${distroInfo.pkgs.dashToDock} ${distroInfo.pkgs.dconf}`
            : `Install packages: ${distroInfo.pkgs.dashToDock}, ${distroInfo.pkgs.dconf}`;

        const copyCommand = (cmd) => {
            try {
                window.get_clipboard()?.set?.(cmd);
            } catch (_e) {}
            window.add_toast?.(new Adw.Toast({title: `Copied: ${cmd}`, timeout: 3}));
        };

        const makeOsxCheckWithLabel = (keyName, text) => {
            const box = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 8, valign: Gtk.Align.CENTER});
            const chk = makeOsxCheckButton(keyName);
            const lbl = new Gtk.Label({label: text, xalign: 0, valign: Gtk.Align.CENTER});
            const click = new Gtk.GestureClick();
            click.connect('released', () => { if (chk.get_sensitive()) chk.set_active(!chk.get_active()); });
            lbl.add_controller(click);
            box.append(chk); box.append(lbl);
            return {box, chk, lbl};
        };
        const makeOsxDropDown = (items, keyName, vals, defV) => {
            const model = new Gtk.StringList();
            for (const it of items) model.append(it);
            const dd = new Gtk.DropDown({model, valign: Gtk.Align.CENTER});
            dd.set_selected(Math.max(0, vals.indexOf(settings.get_string(keyName))));
            dd.connect('notify::selected', () => { const v = vals[dd.get_selected()] || defV; if (settings.get_string(keyName) !== v) settings.set_string(keyName, v); });
            return dd;
        };
        const makeOsxFormPage = (title, iconName) => {
            const page = new Adw.PreferencesPage({title, icon_name: iconName});
            const grp = new Adw.PreferencesGroup();
            const grid = new Gtk.Grid({column_spacing: 12, row_spacing: 11, halign: Gtk.Align.CENTER, margin_top: 14, margin_bottom: 14});
            grp.add(grid); page.add(grp);
            let r = 0;
            const addRow = (t, w) => { if (t) grid.attach(new Gtk.Label({label: t, halign: Gtk.Align.END, valign: Gtk.Align.CENTER, xalign: 1}), 0, r, 1, 1); w.set_halign(Gtk.Align.START); grid.attach(w, 1, r++, 1, 1); };
            const addDivider = () => { grid.attach(new Gtk.Separator({orientation: Gtk.Orientation.HORIZONTAL, margin_top: 4, margin_bottom: 4, hexpand: true}), 0, r++, 2, 1); };
            return {page, grid, addRow, addDivider};
        };
                const shellForm = makeOsxFormPage('Shell', 'applications-graphics-symbolic');
        const shellPage = shellForm.page;
        const shellChk = makeOsxCheckWithLabel('enable-shell-theme', 'Enable top menu bar, popovers, dialogs, and Overview styling');
        shellForm.addRow('Shell:', shellChk.box);
        const panelAppDd = makeOsxDropDown(['Solid', 'Acrylic', 'Transparent'], 'panel-appearance', PANEL_APPEARANCE_OPTIONS, 'solid');
        shellChk.chk.bind_property('active', panelAppDd, 'sensitive', GObject.BindingFlags.SYNC_CREATE);
        shellForm.addRow('Style:', panelAppDd);
        const shellVarDd = makeOsxDropDown(['Auto (System)', 'Light', 'Dark'], 'shell-theme-variant', THEME_OPTIONS, 'auto');
        shellChk.chk.bind_property('active', shellVarDd, 'sensitive', GObject.BindingFlags.SYNC_CREATE);
        shellForm.addRow('Theme:', shellVarDd);
        const panelSizeDd = makeOsxDropDown(['Default', 'Compact'], 'panel-size', PANEL_OPTIONS, 'default');
        shellForm.addRow('Top Bar Size:', panelSizeDd);
        shellForm.addDivider();
        const ovBgDd = makeOsxDropDown(['Default', 'Wallpaper'], 'overview-background', ['default', 'blurred'], 'default');
        shellChk.chk.bind_property('active', ovBgDd, 'sensitive', GObject.BindingFlags.SYNC_CREATE);
        shellForm.addRow('Overview:', ovBgDd);
        shellForm.addRow('', makeOsxCheckWithLabel('hide-panel-in-app-grid', 'Hide Top Bar in App Grid').box);
        shellForm.addRow('', makeOsxCheckWithLabel('disable-workspaces-in-app-grid', 'Disable Workspace Thumbnails in App Grid').box);
        // 3. APPS TAB
        const appsForm = makeOsxFormPage('Apps', 'application-x-executable-symbolic');
        const appsPage = appsForm.page;
        const appThemeChk = makeOsxCheckWithLabel('enable-app-theme', 'Enable OS X theme for GTK3, GTK4, and Flatpak apps');
        appsForm.addRow('Applications:', appThemeChk.box);
        appsForm.addRow('', makeOsxCheckWithLabel('enable-window-buttons', 'Traffic-light close, minimize, and maximize buttons').box);
        const fpBtn = new Gtk.Button({label: 'Grant Access', valign: Gtk.Align.CENTER});
        const fpGlobalPath = GLib.build_filenamev([GLib.get_user_data_dir(), 'flatpak', 'overrides', 'global']);
        const refreshFpLabel = () => {
            let okCfg = false;
            try { if (GLib.file_test(fpGlobalPath, GLib.FileTest.EXISTS)) { const [ok, b] = GLib.file_get_contents(fpGlobalPath); if (ok) { const t = new TextDecoder().decode(b); okCfg = t.includes('xdg-config/gtk-3.0') && t.includes('xdg-config/gtk-4.0'); } } } catch (_e) {}
            fpBtn.set_label(okCfg ? 'Configured ✓' : 'Grant Access');
            fpBtn.set_sensitive(!okCfg && appThemeChk.chk.get_active());
        };
        refreshFpLabel(); appThemeChk.chk.connect('toggled', refreshFpLabel);
        fpBtn.connect('clicked', () => { fpBtn.set_sensitive(false); try { Gio.Subprocess.new(['flatpak', 'override', '--user', '--filesystem=xdg-config/gtk-3.0:ro', '--filesystem=xdg-config/gtk-4.0:ro'], Gio.SubprocessFlags.NONE).wait_check_async(null, refreshFpLabel); } catch (_e) { refreshFpLabel(); } });
        appsForm.addRow('Flatpak Access:', fpBtn);
        appsForm.addDivider();
        const sysPrefsChk = makeOsxCheckWithLabel('enable-system-prefs', 'Use OS X category grid when opening System Settings');
        const syncSysPrefsDesktop = () => {
            const appsDir = GLib.build_filenamev([GLib.get_user_data_dir(), 'applications']);
            const dbusDir = GLib.build_filenamev([GLib.get_user_data_dir(), 'dbus-1', 'services']);
            const deskPath = GLib.build_filenamev([appsDir, 'org.gnome.Settings.desktop']);
            const svcPath = GLib.build_filenamev([dbusDir, 'org.gnome.Settings.service']);
            if (settings.get_boolean('enable-system-prefs')) {
                GLib.mkdir_with_parents(appsDir, 0o755); GLib.mkdir_with_parents(dbusDir, 0o755);
                const soPath = GLib.build_filenamev([this.path, 'libgnomericks-cc.so']);
                GLib.file_set_contents(deskPath, `[Desktop Entry]\nName=System Preferences\nName[ru]=Системные настройки\nComment=OS X System Preferences\nExec=env LD_PRELOAD=${soPath} /usr/bin/gnome-control-center\nIcon=org.gnome.Settings\nTerminal=false\nType=Application\nDBusActivatable=false\nStartupNotify=true\nCategories=GNOME;GTK;Settings;\nKeywords=Preferences;Settings;\n`);
                GLib.file_set_contents(svcPath, `[D-BUS Service]\nName=org.gnome.Settings\nExec=/usr/bin/env LD_PRELOAD=${soPath} /usr/bin/gnome-control-center --gapplication-service\n`);
            } else { try { Gio.File.new_for_path(deskPath).delete(null); } catch (_e) {} try { Gio.File.new_for_path(svcPath).delete(null); } catch (_e) {} }
            try { GLib.spawn_command_line_async(`update-desktop-database ${appsDir}`); } catch (_e) {}
        };
        syncSysPrefsDesktop();
        const spSig = settings.connect('changed::enable-system-prefs', syncSysPrefsDesktop);
        window.connect('close-request', () => { settings.disconnect(spSig); return false; });
        appsForm.addRow('System Settings:', sysPrefsChk.box);
        const syncBox = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 10, valign: Gtk.Align.CENTER});
        const syncBtn = new Gtk.Button({label: 'Sync Now', valign: Gtk.Align.CENTER});
        const syncLbl = new Gtk.Label({label: 'Ready', xalign: 0, valign: Gtk.Align.CENTER, opacity: 0.72});
        syncBtn.connect('clicked', () => { try { GLib.spawn_command_line_sync(`python3 ${GLib.build_filenamev([this.path, 'sync-system-prefs.py'])}`); syncLbl.set_label('Synced ✓'); } catch (_e) {} });
        syncBox.append(syncBtn); syncBox.append(syncLbl);
        appsForm.addRow('Panels Cache:', syncBox);
        // 4. DOCK TAB
        const dockForm = makeOsxFormPage('Dock', 'user-desktop-symbolic');
        const dockPage = dockForm.page;
        const dockChk = makeOsxCheckWithLabel('enable-dock-theme', 'Enable 3D Glass Dock (requires Dash to Dock)');
        dockForm.addRow('Dock:', dockChk.box);
        const dockThemeDd = makeOsxDropDown(['Auto (System)', 'Light', 'Dark'], 'shelf-theme', THEME_OPTIONS, 'auto');
        dockChk.chk.bind_property('active', dockThemeDd, 'sensitive', GObject.BindingFlags.SYNC_CREATE);
        dockForm.addRow('Theme:', dockThemeDd);
        dockForm.addDivider();
        const sizeBox = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 2, width_request: 230});
        const adj = new Gtk.Adjustment({lower: 24, upper: 96, step_increment: 1, page_increment: 4, value: settings.get_int('max-icon-size')});
        const scale = new Gtk.Scale({orientation: Gtk.Orientation.HORIZONTAL, adjustment: adj, digits: 0, draw_value: false, hexpand: true});
        adj.connect('value-changed', () => { const v = Math.round(adj.get_value()); if (settings.get_int('max-icon-size') !== v) settings.set_int('max-icon-size', v); });
        const marksRow = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL});
        marksRow.append(new Gtk.Label({label: 'Small', xalign: 0, hexpand: true, css_classes: ['dim-label']}));
        marksRow.append(new Gtk.Label({label: 'Large', xalign: 1, hexpand: true, css_classes: ['dim-label']}));
        sizeBox.append(scale); sizeBox.append(marksRow);
        dockChk.chk.bind_property('active', sizeBox, 'sensitive', GObject.BindingFlags.SYNC_CREATE);
        dockForm.addRow('Size:', sizeBox);
        // 5. TWEAKS TAB
        const tweaksForm = makeOsxFormPage('Tweaks', 'preferences-other-symbolic');
        const tweaksPage = tweaksForm.page;
        const schedChk = makeOsxCheckWithLabel('auto-theme-schedule', 'Automatically switch Light and Dark mode');
        tweaksForm.addRow('Schedule:', schedChk.box);
        const makeTimePill = (keyName, defH, defM) => {
            const parts = (settings.get_string(keyName) || '').split(':');
            const initH = parts.length === 2 ? Math.min(23, Math.max(0, parseInt(parts.at(0), 10) || 0)) : defH;
            const initM = parts.length === 2 ? Math.min(59, Math.max(0, parseInt(parts.at(1), 10) || 0)) : defM;
            const box = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 2, valign: Gtk.Align.CENTER, css_classes: ['gnomericks-timepill']});
            const hSpin = new Gtk.SpinButton({adjustment: new Gtk.Adjustment({lower: 0, upper: 23, step_increment: 1, value: initH}), digits: 0, wrap: true, width_chars: 2, css_classes: ['gnomericks-timespin']});
            const mSpin = new Gtk.SpinButton({adjustment: new Gtk.Adjustment({lower: 0, upper: 59, step_increment: 1, value: initM}), digits: 0, wrap: true, width_chars: 2, css_classes: ['gnomericks-timespin']});
            for (const sp of [hSpin, mSpin]) sp.connect('output', () => { sp.set_text(String(sp.get_value_as_int()).padStart(2, '0')); return true; });
            const save = () => { const v = String(hSpin.get_value_as_int()).padStart(2, '0') + ':' + String(mSpin.get_value_as_int()).padStart(2, '0'); if (settings.get_string(keyName) !== v) settings.set_string(keyName, v); };
            hSpin.connect('value-changed', save); mSpin.connect('value-changed', save);
            box.append(hSpin); box.append(new Gtk.Label({label: ':', css_classes: ['gnomericks-timecolon']})); box.append(mSpin);
            schedChk.chk.bind_property('active', box, 'sensitive', GObject.BindingFlags.SYNC_CREATE);
            return box;
        };
        tweaksForm.addRow('Light Theme:', makeTimePill('auto-theme-light-time', 7, 0));
        tweaksForm.addRow('Dark Theme:', makeTimePill('auto-theme-dark-time', 20, 0));
        const notifyChk = makeOsxCheckWithLabel('auto-theme-notify', 'Show notification on theme switch');
        schedChk.chk.bind_property('active', notifyChk.box, 'sensitive', GObject.BindingFlags.SYNC_CREATE);
        tweaksForm.addRow('', notifyChk.box);
        const statusLbl = new Gtk.Label({label: '', xalign: 0, opacity: 0.72});
        tweaksForm.addRow('Status:', statusLbl);
        const updateSchedStatus = () => {
            if (!settings.get_boolean('auto-theme-schedule')) { statusLbl.set_label('Disabled'); return; }
            const lStr = settings.get_string('auto-theme-light-time') || '07:00', dStr = settings.get_string('auto-theme-dark-time') || '20:00';
            const toSec = (t, dh) => { const x = t.split(':'); return x.length === 2 ? (parseInt(x.at(0), 10) || 0) * 3600 + (parseInt(x.at(1), 10) || 0) * 60 : dh * 3600; };
            const now = new Date(), c = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
            const toL = (toSec(lStr, 7) - c + 86400) % 86400 || 86400, toD = (toSec(dStr, 20) - c + 86400) % 86400 || 86400;
            const rem = Math.min(toL, toD), hh = Math.floor(rem / 3600), mm = Math.floor((rem % 3600) / 60), ss = rem % 60;
            statusLbl.set_label(`Next: ${toD <= toL ? 'Dark (' + dStr + ')' : 'Light (' + lStr + ')'} in ${hh > 0 ? hh + 'h ' : ''}${mm}m ${ss}s`);
        };
        updateSchedStatus(); const statusTimer = setInterval(updateSchedStatus, 1000);
        const osxPrefCss = new Gtk.CssProvider();
        osxPrefCss.load_from_string(
            '.gnomericks-band-light { background-color: transparent; border-bottom: 1px solid alpha(currentColor, 0.10); } ' +
            '.gnomericks-band-shaded { background-color: alpha(currentColor, 0.038); border-bottom: 1px solid alpha(currentColor, 0.10); } ' +
            'button.gnomericks-cat-btn { background: none; background-image: none; border: none; box-shadow: none; padding: 10px 14px; min-width: 112px; border-radius: 9px; transition: opacity 180ms ease, background-color 140ms ease; } ' +
            'button.gnomericks-cat-btn:hover { background-color: alpha(currentColor, 0.07); } ' +
            'button.gnomericks-cat-btn.dimmed { opacity: 0.22; } ' +
            'button.gnomericks-cat-btn.matched { background-color: alpha(@accent_bg_color, 0.16); } ' +
            'label.gnomericks-cat-lbl { font-size: 13px; line-height: 1.2; } ' +
            'headerbar .gnomericks-nav-grp > button, headerbar .gnomericks-nav-grp > button:disabled { min-width: 20px; padding: 1px 3px; font-size: 11px; } ' +
            'headerbar .gnomericks-nav-grp > button:disabled, headerbar button.gnomericks-showall:disabled { color: alpha(@window_fg_color, 0.38); opacity: 1; } ' +
            'headerbar .gnomericks-nav-grp > button:first-child { border-radius: 5px 0 0 5px; border-right: none; } ' +
            'headerbar .gnomericks-nav-grp > button:last-child { border-radius: 0 5px 5px 0; border-left: none; margin-left: 0; } ' +
            'headerbar entry.gnomericks-search { min-height: 26px; border-radius: 13px; padding: 0 10px; font-size: 13px; }'
        );
        Gtk.StyleContext.add_provider_for_display(window.get_display(), osxPrefCss, Gtk.STYLE_PROVIDER_PRIORITY_USER + 3);

        const debugPage = buildDebugPage();
        const categories = [
            { id: 'shell', title: 'Appearance', label: 'Appearance', band: 0, icons: ['preferences-desktop-wallpaper', 'preferences-desktop-theme', 'applications-graphics'], keywords: 'appearance theme style dark light accent wallpaper blur panel top bar overview shell', page: shellPage },
            { id: 'dock', title: 'Dock', label: 'Dock', band: 0, icons: ['user-desktop', 'preferences-desktop-display', 'preferences-system-windows'], keywords: 'dock dash panel size icon magnification autohide position', page: dockPage },
            { id: 'apps', title: 'Apps & GTK', label: 'Apps & GTK', band: 0, icons: ['system-software-install', 'preferences-desktop-apps', 'application-x-executable'], keywords: 'apps gtk gtk3 gtk4 libadwaita buttons traffic lights window controls system preferences gnome control center sync', page: appsPage },
            { id: 'tweaks', title: 'Auto Theme', label: 'Auto Theme', band: 1, icons: ['preferences-system-time', 'x-office-calendar', 'appointment-soon'], keywords: 'auto theme schedule light dark time timer tweaks', page: tweaksPage },
            { id: 'overview', title: 'Info', label: 'Info', band: 1, icons: ['help-about', 'dialog-information', 'preferences-system'], keywords: 'info overview how it works dependencies install packages about', page: overviewPage },
            { id: 'debug', title: 'Visual Debug', label: 'Visual Debug', band: 1, icons: ['preferences-color', 'applications-graphics', 'preferences-other'], keywords: 'visual debug widgets test buttons switches sliders comborow calendar', page: debugPage },
        ];

        const rootTv = new Adw.ToolbarView();
        const hb = new Adw.HeaderBar({show_end_title_buttons: false, show_start_title_buttons: false});
        hb.pack_start(new Gtk.WindowControls({side: Gtk.PackType.START}));

        const navGrp = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 0, valign: Gtk.Align.CENTER, css_classes: ['linked', 'gnomericks-nav-grp']});
        const backBtn = new Gtk.Button({label: '◀', sensitive: false, valign: Gtk.Align.CENTER});
        const fwdBtn = new Gtk.Button({label: '▶', sensitive: false, valign: Gtk.Align.CENTER});
        navGrp.append(backBtn);
        navGrp.append(fwdBtn);
        hb.pack_start(navGrp);

        const showAllBtn = new Gtk.Button({label: 'Show All', sensitive: false, valign: Gtk.Align.CENTER, css_classes: ['gnomericks-showall']});
        hb.pack_start(showAllBtn);

        const hdrTitle = new Gtk.Label({label: 'Gnomericks', css_classes: ['title']});
        hb.set_title_widget(hdrTitle);

        const searchEntry = new Gtk.SearchEntry({placeholder_text: 'Search', width_chars: 15, valign: Gtk.Align.CENTER, css_classes: ['gnomericks-search']});
        hb.pack_end(searchEntry);
        rootTv.add_top_bar(hb);

        const stack = new Gtk.Stack({transition_type: Gtk.StackTransitionType.NONE, vexpand: true, hexpand: true});
        const homeBox = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 0, vexpand: true, hexpand: true});
        const iconTheme = Gtk.IconTheme.get_for_display(window.get_display());
        const catItems = [];

        for (let b = 0; b < 2; b++) {
            const band = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 0, hexpand: true, vexpand: true, css_classes: [b === 0 ? 'gnomericks-band-light' : 'gnomericks-band-shaded']});
            const inner = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 12, homogeneous: true, hexpand: true, valign: Gtk.Align.CENTER, margin_start: 28, margin_end: 28, margin_top: 16, margin_bottom: 16});
            for (const cat of categories.filter(c => c.band === b)) {
                let chosenIcon = 'application-x-executable';
                for (const ic of cat.icons) {
                    if (iconTheme.has_icon(ic)) { chosenIcon = ic; break; }
                }
                const vbox = new Gtk.Box({orientation: Gtk.Orientation.VERTICAL, spacing: 7, halign: Gtk.Align.CENTER, valign: Gtk.Align.START});
                vbox.append(new Gtk.Image({icon_name: chosenIcon, pixel_size: 54, halign: Gtk.Align.CENTER}));
                vbox.append(new Gtk.Label({label: cat.label, justify: Gtk.Justification.CENTER, css_classes: ['gnomericks-cat-lbl'], halign: Gtk.Align.CENTER}));
                const btn = new Gtk.Button({child: vbox, halign: Gtk.Align.CENTER, valign: Gtk.Align.START, css_classes: ['gnomericks-cat-btn']});
                btn.connect('clicked', () => navigateTo(cat.id, true));
                inner.append(btn);
                catItems.push({btn, cat});
            }
            band.append(inner);
            homeBox.append(band);
        }

        stack.add_named(homeBox, 'home');
        for (const cat of categories) stack.add_named(cat.page, cat.id);
        stack.set_visible_child_name('home');

        const history = ['home'];
        let histIdx = 0;
        let fadeTimerId = 0;

        const updateNavUi = (targetId) => {
            backBtn.set_sensitive(histIdx > 0);
            fwdBtn.set_sensitive(histIdx < history.length - 1);
            showAllBtn.set_sensitive(targetId !== 'home');
            const found = categories.find(c => c.id === targetId);
            const t = targetId === 'home' ? 'Gnomericks' : (found ? found.title : 'Gnomericks');
            hdrTitle.set_label(t);
            window.set_title(t);
        };

        const navigateTo = (targetId, pushHist) => {
            if (stack.get_visible_child_name() === targetId) return;
            if (pushHist) { history.splice(histIdx + 1); history.push(targetId); histIdx = history.length - 1; }
            updateNavUi(targetId);
            if (fadeTimerId) { GLib.source_remove(fadeTimerId); fadeTimerId = 0; }
            let step = 0;
            const totalSteps = 25, half = 12;
            let switched = false;
            fadeTimerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
                step++;
                if (step <= half) {
                    const t = step / half;
                    stack.set_opacity(1.0 - (t * t * (3 - 2 * t)));
                } else {
                    if (!switched) { switched = true; stack.set_visible_child_name(targetId); }
                    const t = Math.min(1.0, (step - half) / (totalSteps - half));
                    stack.set_opacity(t * t * (3 - 2 * t));
                }
                if (step >= totalSteps) { stack.set_opacity(1.0); fadeTimerId = 0; return GLib.SOURCE_REMOVE; }
                return GLib.SOURCE_CONTINUE;
            });
        };

        backBtn.connect('clicked', () => { if (histIdx > 0) { histIdx--; navigateTo(history.at(histIdx), false); } });
        fwdBtn.connect('clicked', () => { if (histIdx < history.length - 1) { histIdx++; navigateTo(history.at(histIdx), false); } });
        showAllBtn.connect('clicked', () => { searchEntry.set_text(''); navigateTo('home', true); });

        searchEntry.connect('search-changed', () => {
            const q = (searchEntry.get_text() || '').trim().toLowerCase();
            if (q.length > 0 && stack.get_visible_child_name() !== 'home') navigateTo('home', true);
            for (const item of catItems) {
                item.btn.remove_css_class('dimmed');
                item.btn.remove_css_class('matched');
                if (q.length > 0) {
                    const hay = `${item.cat.title} ${item.cat.keywords}`.toLowerCase();
                    if (hay.includes(q)) item.btn.add_css_class('matched');
                    else item.btn.add_css_class('dimmed');
                }
            }
        });


        const clearSearchHighlight = () => {
            if ((searchEntry.get_text() || '').length > 0) {
                searchEntry.set_text('');
            }
            for (const item of catItems) {
                item.btn.remove_css_class('dimmed');
                item.btn.remove_css_class('matched');
            }
            window.set_focus(null);
        };

        searchEntry.connect('stop-search', () => clearSearchHighlight());

        const entryKeyCtrl = new Gtk.EventControllerKey({propagation_phase: Gtk.PropagationPhase.CAPTURE});
        entryKeyCtrl.connect('key-pressed', (_ctrl, keyval) => {
            if (keyval === 0xff1b) {
                clearSearchHighlight();
                return true;
            }
            return false;
        });
        searchEntry.add_controller(entryKeyCtrl);

        const winKeyCtrl = new Gtk.EventControllerKey({propagation_phase: Gtk.PropagationPhase.CAPTURE});
        winKeyCtrl.connect('key-pressed', (_ctrl, keyval) => {
            if (keyval === 0xff1b) {
                clearSearchHighlight();
                return true;
            }
            return false;
        });
        window.add_controller(winKeyCtrl);

        const winClick = new Gtk.GestureClick({propagation_phase: Gtk.PropagationPhase.CAPTURE});
        winClick.connect('pressed', (_g, _n, x, y) => {
            const picked = window.pick(x, y, Gtk.PickFlags.DEFAULT);
            let w = picked;
            let onControl = false;
            while (w) {
                if (w === searchEntry || w instanceof Gtk.Button) {
                    onControl = true;
                    break;
                }
                w = w.get_parent();
            }
            if (!onControl) clearSearchHighlight();
        });
        window.add_controller(winClick);
        GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            window.set_focus(null);
            return GLib.SOURCE_REMOVE;
        });

        rootTv.set_content(stack);
        window.set_content(rootTv);
        window.set_default_size(680, 460);
        window.set_resizable(false);

        window.connect('close-request', () => {
            clearInterval(statusTimer);
            return false;
        });

    }
}
