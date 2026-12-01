import Clutter from 'gi://Clutter';
import GdkPixbuf from 'gi://GdkPixbuf';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ACCENT_GRADIENTS} from './palette.js';

export class ShellThemeManager {
    constructor(extensionPath, settings) {
        this._extensionPath = extensionPath;
        this._settings = settings;
        this._ifaceSettings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});
        this._bgSettings = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});

        this._lightFile = Gio.File.new_for_path(
            GLib.build_filenamev([extensionPath, 'theme', 'mavericks-shell.css'])
        );
        this._darkFile = Gio.File.new_for_path(
            GLib.build_filenamev([extensionPath, 'theme', 'mavericks-shell-dark.css'])
        );
        this._accentFile = Gio.File.new_for_path(
            GLib.build_filenamev([extensionPath, 'theme', 'mavericks-accent-dynamic.css'])
        );
        this._activeFile = null;
        this._accentLoaded = false;
        this._blurBgActor = null;
        this._blurClone = null;

        this._enableSigId = this._settings.connect('changed::enable-shell-theme', () => this.sync());
        this._variantSigId = this._settings.connect('changed::shell-theme-variant', () => this.sync());
        this._appSigId = this._settings.connect('changed::panel-appearance', () => this.sync());
        this._ifaceSigId = this._ifaceSettings.connect('changed::color-scheme', () => this.sync());
        this._accentSigId = this._ifaceSettings.connect('changed::accent-color', () => this.sync());
        this._bgUriId = this._bgSettings.connect('changed::picture-uri', () => this.sync());
        this._bgUriDarkId = this._bgSettings.connect('changed::picture-uri-dark', () => this.sync());

        this._startupId = Main.layoutManager?.connect('startup-complete', () => {
            this._destroyBlurActor();
            this.sync();
        });
        this.sync();
    }

    _resolveIsDark() {
        const variant = this._settings?.get_string('shell-theme-variant') || 'auto';
        if (variant === 'dark')
            return true;
        if (variant === 'light')
            return false;
        const scheme = this._ifaceSettings?.get_string('color-scheme') || 'default';
        return scheme === 'prefer-dark';
    }

    _sampleWallpaperVibrancy(isDark) {
        try {
            const key = isDark ? 'picture-uri-dark' : 'picture-uri';
            let uri = this._bgSettings?.get_string(key) || this._bgSettings?.get_string('picture-uri') || '';
            if (uri.startsWith('file://'))
                uri = GLib.filename_from_uri(uri);
            if (!uri || !GLib.file_test(uri, GLib.FileTest.EXISTS))
                return isDark ? {top: 'rgb(26, 44, 41)', bot: 'rgb(16, 28, 26)'} : {top: 'rgb(198, 255, 244)', bot: 'rgb(162, 242, 226)'};

            const pb = GdkPixbuf.Pixbuf.new_from_file_at_scale(uri, 32, 16, false);
            const pixels = pb.get_pixels();
            const nChannels = pb.get_n_channels();
            const rowstride = pb.get_rowstride();
            let rSum = 0, gSum = 0, bSum = 0, count = 0;

            for (let y = 0; y < 2; y++) {
                for (let x = 0; x < 32; x++) {
                    const idx = y * rowstride + x * nChannels;
                    rSum += pixels[idx];
                    gSum += pixels[idx + 1];
                    bSum += pixels[idx + 2];
                    count++;
                }
            }

            let r = (rSum / count) / 255;
            let g = (gSum / count) / 255;
            let b = (bSum / count) / 255;

            const max = Math.max(r, g, b), min = Math.min(r, g, b);
            let h = 0, s = 0, l = (max + min) / 2;
            if (max !== min) {
                const d = max - min;
                s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
                if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
                else if (max === g) h = ((b - r) / d + 2) / 6;
                else h = ((r - g) / d + 4) / 6;
            }

            const hue2rgb = (p, q, t) => {
                if (t < 0) t += 1;
                if (t > 1) t -= 1;
                if (t < 1 / 6) return p + (q - p) * 6 * t;
                if (t < 1 / 2) return q;
                if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
                return p;
            };
            const hslToRgb = (hh, ss, ll) => {
                if (ss === 0) return [Math.round(ll * 255), Math.round(ll * 255), Math.round(ll * 255)];
                const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss;
                const p = 2 * ll - q;
                return [
                    Math.round(hue2rgb(p, q, hh + 1 / 3) * 255),
                    Math.round(hue2rgb(p, q, hh) * 255),
                    Math.round(hue2rgb(p, q, hh - 1 / 3) * 255),
                ];
            };

            if (isDark) {
                const sDark = Math.min(0.45, Math.max(0.28, s * 1.15));
                const [r1, g1, b1] = hslToRgb(h, sDark, 0.16);
                const [r2, g2, b2] = hslToRgb(h, sDark, 0.09);
                return {top: `rgb(${r1}, ${g1}, ${b1})`, bot: `rgb(${r2}, ${g2}, ${b2})`};
            }

            const sVivid = Math.min(1.0, Math.max(0.88, s * 2.6));
            const [rTop, gTop, bTop] = hslToRgb(h, sVivid, 0.88);
            const [rBot, gBot, bBot] = hslToRgb(h, sVivid, 0.78);
            const res = {top: `rgb(${rTop}, ${gTop}, ${bTop})`, bot: `rgb(${rBot}, ${gBot}, ${bBot})`};
            log(`[Gnomericks] Acrylic sampled hue=${h.toFixed(2)} top=${res.top} bot=${res.bot}`);
            return res;
        } catch (e) {
            log(`[Gnomericks] Acrylic fallback used: ${e}`);
            return isDark
                ? {top: 'rgb(26, 44, 41)', bot: 'rgb(16, 28, 26)'}
                : {top: 'rgb(198, 255, 244)', bot: 'rgb(162, 242, 226)'};
        }
    }

    _destroyBlurActor() {
        const bgGroup = Main.layoutManager?._backgroundGroup;
        if (bgGroup && this._bgChildAddedId) {
            try { bgGroup.disconnect(this._bgChildAddedId); } catch (_e) {}
            this._bgChildAddedId = null;
        }
        if (this._blurBgActor) {
            try { Main.layoutManager?.removeChrome?.(this._blurBgActor); } catch (_e) {}
            try { this._blurBgActor.destroy(); } catch (_e) {}
            this._blurBgActor = null;
            this._blurClone = null;
        }
    }

    _syncBlurActor(enabled, appearance) {
        const panelBox = Main.layoutManager?.panelBox;
        const uiGroup = Main.layoutManager?.uiGroup;
        const bgGroup = Main.layoutManager?._backgroundGroup;
        if (!panelBox || !uiGroup || !bgGroup)
            return;

        const wantBlur = enabled && appearance === 'acrylic';
        const isDark = this._resolveIsDark();

        if (wantBlur && !this._blurBgActor) {
            const bgSource = bgGroup.get_child_at_index(0);
            if (!bgSource) {
                if (!this._bgChildAddedId) {
                    this._bgChildAddedId = bgGroup.connect('child-added', () => {
                        this._destroyBlurActor();
                        this.sync();
                    });
                }
                return;
            }
            try {
                const container = new St.Widget({
                    name: 'gnomericks-acrylic-bg',
                    reactive: false,
                    can_focus: false,
                    clip_to_allocation: true,
                    layout_manager: new Clutter.BinLayout(),
                });
                const clone = new Clutter.Clone({
                    source: bgSource,
                    x_expand: true,
                    y_align: Clutter.ActorAlign.START,
                });
                const blurFx = new Shell.BlurEffect({mode: Shell.BlurMode.ACTOR});
                if ('radius' in blurFx)
                    blurFx.radius = 36;
                else if ('sigma' in blurFx)
                    blurFx.sigma = 28;
                clone.add_effect(blurFx);

                const bcFx = new Clutter.BrightnessContrastEffect();
                bcFx.set_brightness(isDark ? 0.38 : 0.62);
                bcFx.set_contrast(isDark ? 0.54 : 0.64);
                clone.add_effect_with_name('bc', bcFx);

                container.add_child(clone);
                container.add_constraint(new Clutter.BindConstraint({
                    source: panelBox,
                    coordinate: Clutter.BindCoordinate.ALL,
                }));
                Main.layoutManager.addChrome(container, {
                    affectsStruts: false,
                    trackFullscreen: true,
                });
                uiGroup.set_child_below_sibling(container, panelBox);
                this._blurBgActor = container;
                this._blurClone = clone;

                this._bgChildAddedId = bgGroup.connect('child-added', () => {
                    this._destroyBlurActor();
                    this.sync();
                });
            } catch (_e) {}
        } else if (wantBlur && this._blurClone) {
            const bc = this._blurClone.get_effect('bc');
            if (bc) {
                bc.set_brightness(isDark ? 0.38 : 0.62);
                bc.set_contrast(isDark ? 0.54 : 0.64);
            }
        } else if (!wantBlur && this._blurBgActor) {
            this._destroyBlurActor();
        }
    }

    _writeAccentCss(isDark, appearance) {
        const themeDir = this._lightFile?.get_parent()?.get_path() || '';
        const stageW = global.stage?.width || Main.layoutManager?.primaryMonitor?.width || 1280;
        const accent = this._ifaceSettings?.get_string('accent-color') || 'blue';
        const pal = ACCENT_GRADIENTS[accent] || ACCENT_GRADIENTS.blue;
        const panelActiveBg = `background-color: ${pal.end} !important;\n    background-gradient-direction: vertical !important;\n    background-gradient-start: ${pal.start} !important;\n    background-gradient-end: ${pal.end} !important;`;

        const menuActiveBg = `background-color: ${pal.end} !important;\n    background-gradient-direction: vertical !important;\n    background-gradient-start: ${pal.start} !important;\n    background-gradient-end: ${pal.end} !important;`;

        let panelSurfaceCss = '';
        if (appearance === 'acrylic') {
            const vib = this._sampleWallpaperVibrancy(isDark);
            panelSurfaceCss = `
#panel {
    background-color: ${vib.bot} !important;
    background-gradient-direction: vertical !important;
    background-gradient-start: ${vib.top} !important;
    background-gradient-end: ${vib.bot} !important;
    border-bottom: none !important;
}`;
        } else if (appearance === 'transparent') {
            const solidMax = isDark
                ? `background-color: #232528 !important;\n    background-gradient-direction: vertical !important;\n    background-gradient-start: #2e3034 !important;\n    background-gradient-end: #1c1e21 !important;`
                : `background-color: #c5c8ce !important;\n    background-gradient-direction: vertical !important;\n    background-gradient-start: #dcdfe4 !important;\n    background-gradient-end: #b6bac2 !important;`;

            const maxText = isDark ? '' : `
#panelBox.gnomericks-panel-no-shadow #panel .panel-button,
#panelBox.gnomericks-panel-no-shadow #panel .panel-button StLabel,
#panelBox.gnomericks-panel-no-shadow #panel .panel-button StIcon {
    color: #141416 !important;
    text-shadow: 0 1px 0 rgba(255, 255, 255, 0.55) !important;
}
#panelBox.gnomericks-panel-no-shadow #panel .workspace-dot {
    background-color: #1f1f22 !important;
}`;
            panelSurfaceCss = `
#panelBox { box-shadow: none !important; }
#panelBox.gnomericks-panel-no-shadow { box-shadow: 0 3px 6px rgba(0, 0, 0, 0.32) !important; }
#panel {
    box-shadow: none !important;
    background-color: rgba(0, 0, 0, 0.01) !important;
    background-gradient-direction: vertical !important;
    background-gradient-start: rgba(0, 0, 0, 0.64) !important;
    background-gradient-end: rgba(0, 0, 0, 0.0) !important;
    border-bottom: none !important;
}
#panel .panel-button, #panel .panel-button StLabel, #panel .panel-button StIcon {
    color: #ffffff !important;
    text-shadow: 0 1px 1px rgba(0, 0, 0, 0.28) !important;
    icon-shadow: 0 1px 1px rgba(0, 0, 0, 0.28) !important;
}
#panel .workspace-dot { background-color: #ffffff !important; }
#panelBox.gnomericks-panel-no-shadow #panel { ${solidMax} }${maxText}`;
        }

        const lightCalendarCss = isDark ? '' : `
.datemenu-today-button, .datemenu-today-button .day-label, .datemenu-today-button .date-label {
    color: #141416 !important;
}
.datemenu-today-button:hover, .datemenu-today-button:focus {
    background-color: rgba(0, 0, 0, 0.06) !important;
    border-radius: 6px;
}
.message-list-placeholder, .message-list-placeholder StLabel, .message-list-placeholder StIcon {
    color: #5c616a !important;
}
.calendar-day, .calendar-day-base, .calendar-day:active, .calendar-day-base:active {
    background-color: transparent !important;
    background-image: none !important;
    box-shadow: none !important;
    color: #141416 !important;
    border: none !important;
    border-radius: 99px;
}
.calendar-day:hover, .calendar-day:focus, .calendar-day-base:hover, .calendar-day-base:focus {
    background-color: rgba(0, 0, 0, 0.09) !important;
    color: #141416 !important;
}
.calendar-nonwork-day {
    background-color: transparent !important;
    color: #52565e !important;
}
.calendar-other-month-day, .calendar-other-month-day.calendar-nonwork-day {
    background-color: transparent !important;
    color: #8c919b !important;
}`;

        let popupTop = isDark ? "rgba(48, 50, 55, 0.97)" : "rgba(226, 229, 234, 0.97)";
        let popupBot = isDark ? "rgba(28, 30, 34, 0.97)" : "rgba(190, 194, 202, 0.97)";
        if (appearance === 'acrylic') {
            popupTop = isDark ? "rgba(40, 58, 54, 0.95)" : "rgba(222, 248, 242, 0.94)";
            popupBot = isDark ? "rgba(24, 36, 34, 0.95)" : "rgba(186, 230, 221, 0.94)";
        }
        const popupShadow = isDark ? "0 3px 6px rgba(0, 0, 0, 0.34)" : "0 3px 6px rgba(0, 0, 0, 0.18)";

        const notifCss = `
.popup-menu-boxpointer {
    -arrow-background-color: ${popupTop} !important;
    -arrow-border-color: ${isDark ? "rgba(255, 255, 255, 0.14)" : "rgba(0, 0, 0, 0.18)"} !important;
    -arrow-border-width: 1px;
    -arrow-border-radius: 12px;
    -arrow-base: 0px;
    -arrow-rise: 0px;
    background-gradient-direction: none !important;
    box-shadow: ${popupShadow} !important;
    border-radius: 12px !important;
}
.popup-menu-content,
.quick-settings,
.quick-toggle-menu {
    background-color: ${popupBot} !important;
    background-gradient-direction: vertical !important;
    background-gradient-start: ${popupTop} !important;
    background-gradient-end: ${popupBot} !important;
    box-shadow: none !important;
    border: 1px solid ${isDark ? "rgba(255, 255, 255, 0.14)" : "rgba(0, 0, 0, 0.18)"} !important;
    border-radius: 12px !important;
}
.datemenu-popover,
.message-list,
.calendar {
    background-color: ${popupBot} !important;
    background-gradient-direction: none !important;
    box-shadow: ${isDark ? "0 2px 6px rgba(0, 0, 0, 0.24)" : "0 2px 5px rgba(0, 0, 0, 0.14)"} !important;
}
.notification-banner {
    margin: 8px 14px 12px 12px !important;
    background-color: ${popupBot} !important;
    background-gradient-direction: none !important;
    box-shadow: ${popupShadow} !important;
    ${!isDark ? "color: #181a1f !important; border: 1px solid rgba(0, 0, 0, 0.22) !important;" : ""}
}
${!isDark ? `
.notification-banner .message,
.notification-banner .message-title,
.notification-banner .message-body,
.notification-banner StLabel {
    color: #181a1f !important;
}
.notification-banner .message-secondary-bin,
.notification-banner .message-secondary-bin StLabel {
    color: #4c515b !important;
}
.notification-banner .message-close-button {
    color: #181a1f !important;
    background-color: rgba(0, 0, 0, 0.08) !important;
    border-radius: 99px !important;
}
.notification-banner .message-close-button:hover {
    color: #000000 !important;
    background-color: rgba(0, 0, 0, 0.16) !important;
}
.notification-banner .notification-button {
    color: #181a1f !important;
    background-color: rgba(255, 255, 255, 0.65) !important;
    border: 1px solid rgba(0, 0, 0, 0.20) !important;
}
.notification-banner .notification-button:hover {
    color: #000000 !important;
    background-color: rgba(255, 255, 255, 0.88) !important;
}
` : ""}
`;

        const css = `/* Dynamic Accent (${accent}, ${appearance}) */
#panelBox { box-shadow: 0 5px 9px rgba(0, 0, 0, 0.50); transition-duration: 220ms; }
#panelBox.gnomericks-panel-no-shadow { box-shadow: 0 3px 6px rgba(0, 0, 0, 0.32); transition-duration: 220ms; }
${panelSurfaceCss}${lightCalendarCss}${notifCss}
#panel .panel-button:hover, #panel .panel-button:active, #panel .panel-button:overview, #panel .panel-button:focus, #panel .panel-button:checked {
    ${panelActiveBg}
    border-radius: 0px;
}
#panel .panel-button:hover StLabel, #panel .panel-button:hover StIcon,
#panel .panel-button:active StLabel, #panel .panel-button:active StIcon,
#panel .panel-button:overview StLabel, #panel .panel-button:overview StIcon,
#panel .panel-button:focus StLabel, #panel .panel-button:focus StIcon,
#panel .panel-button:checked StLabel, #panel .panel-button:checked StIcon {
    color: #ffffff !important;
    text-shadow: 0 1px 1px rgba(0, 0, 0, 0.35) !important;
}
#panel .panel-button:hover .workspace-dot,
#panel .panel-button:active .workspace-dot,
#panel .panel-button:overview .workspace-dot,
#panel .panel-button:checked .workspace-dot {
    background-color: #ffffff !important;
}
.quick-toggle:checked StLabel,
.quick-toggle:checked StIcon {
    color: #ffffff !important;
}
.modal-dialog StEntry {
    border: 1px solid ${pal.border} !important;
}
.popup-menu-item:hover, .popup-menu-item:active, .popup-menu-item.selected, .popup-menu-item:focus {
    ${menuActiveBg}
    color: #ffffff;
}
.quick-toggle-has-menu,
.quick-toggle-has-menu > StBoxLayout {
    background-color: transparent !important;
    background-gradient-direction: none !important;
    border: none !important;
    box-shadow: none !important;
    border-radius: 10px !important;
}
.quick-toggle,
.quick-toggle-has-menu .quick-toggle,
.quick-toggle-menu-button,
.icon-button {
    box-shadow: none !important;
    background-color: ${appearance === 'acrylic'
        ? (isDark ? "rgba(34, 51, 48, 0.96)" : "rgba(196, 234, 226, 0.96)")
        : (isDark ? "rgba(44, 47, 52, 0.96)" : "rgba(202, 206, 214, 0.96)")} !important;
    background-gradient-direction: vertical !important;
    background-gradient-start: ${appearance === 'acrylic'
        ? (isDark ? "rgba(44, 65, 61, 0.96)" : "rgba(218, 246, 240, 0.96)")
        : (isDark ? "rgba(56, 60, 66, 0.96)" : "rgba(226, 229, 234, 0.96)")} !important;
    background-gradient-end: ${appearance === 'acrylic'
        ? (isDark ? "rgba(26, 40, 37, 0.96)" : "rgba(178, 222, 213, 0.96)")
        : (isDark ? "rgba(34, 36, 40, 0.96)" : "rgba(186, 190, 198, 0.96)")} !important;
    ${appearance === 'acrylic' ? `border-color: ${isDark ? "rgba(140, 220, 204, 0.16)" : "rgba(18, 72, 62, 0.22)"} !important;` : ''}
}
.quick-toggle {
    border-radius: 10px !important;
}
.quick-toggle-has-menu .quick-toggle,
.quick-toggle-has-menu .quick-toggle:ltr {
    border-radius: 10px 0 0 10px !important;
    border-top-left-radius: 10px !important;
    border-bottom-left-radius: 10px !important;
    border-top-right-radius: 0px !important;
    border-bottom-right-radius: 0px !important;
    border-right: none !important;
}
.quick-toggle-menu-button,
.quick-toggle-menu-button:ltr,
.quick-toggle-has-menu .quick-toggle-menu-button,
.quick-toggle-has-menu .quick-toggle-menu-button:ltr {
    border-radius: 0 10px 10px 0 !important;
    border-top-left-radius: 0px !important;
    border-bottom-left-radius: 0px !important;
    border-top-right-radius: 10px !important;
    border-bottom-right-radius: 10px !important;
}
.quick-settings-system-item .icon-button:first-child,
.quick-settings-system-item > StButton:first-child {
    border-radius: 10px !important;
}
.quick-toggle:hover, .quick-toggle-has-menu .quick-toggle:hover, .quick-toggle-menu-button:hover, .icon-button:hover {
    background-color: ${appearance === 'acrylic'
        ? (isDark ? "rgba(24, 37, 34, 0.98)" : "rgba(172, 218, 209, 0.98)")
        : (isDark ? "rgba(56, 60, 66, 0.98)" : "rgba(186, 191, 200, 0.98)")} !important;
    background-gradient-direction: vertical !important;
    background-gradient-start: ${appearance === 'acrylic'
        ? (isDark ? "rgba(34, 51, 48, 0.98)" : "rgba(196, 234, 226, 0.98)")
        : (isDark ? "rgba(66, 70, 77, 0.98)" : "rgba(204, 209, 217, 0.98)")} !important;
    background-gradient-end: ${appearance === 'acrylic'
        ? (isDark ? "rgba(18, 28, 26, 0.98)" : "rgba(156, 206, 196, 0.98)")
        : (isDark ? "rgba(44, 47, 52, 0.98)" : "rgba(168, 174, 184, 0.98)")} !important;
}
.quick-toggle:checked, .quick-toggle-has-menu .quick-toggle:checked, .quick-toggle-menu-button:checked,
.toggle-switch:checked, .calendar-today, .calendar-today:hover, .modal-dialog-button:default, .modal-dialog-button:focus {
    background-color: ${pal.end} !important;
    background-gradient-direction: vertical !important;
    background-gradient-start: ${pal.start} !important;
    background-gradient-end: ${pal.end} !important;
    border-color: ${pal.border} !important;
    color: #ffffff !important;
}
.quick-toggle:checked:hover, .quick-toggle-has-menu .quick-toggle:checked:hover, .quick-toggle-menu-button:checked:hover,
.modal-dialog-button:default:hover {
    background-color: ${pal.border} !important;
    background-gradient-direction: vertical !important;
    background-gradient-start: ${pal.end} !important;
    background-gradient-end: ${pal.border} !important;
    border-color: ${pal.border} !important;
    color: #ffffff !important;
}

.osd-window {
    min-width: 156px !important;
    min-height: 156px !important;
    width: 156px !important;
    height: 156px !important;
    padding: 16px 16px 15px 16px !important;
    margin-bottom: 118px !important;
    border-radius: 16px !important;
    background-color: rgba(34, 36, 40, 0.84) !important;
    background-gradient-direction: none !important;
    border: 1px solid rgba(255, 255, 255, 0.16) !important;
    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.36) !important;
    spacing: 8px !important;
}
.osd-window StIcon {
    icon-size: 84px !important;
    width: 96px !important;
    height: 84px !important;
    color: #ffffff !important;
    margin-top: 2px !important;
    margin-bottom: 6px !important;
}
.osd-window .level {
    width: 116px !important;
    height: 8px !important;
    -barlevel-height: 8px !important;
    -barlevel-background-color: rgba(255, 255, 255, 0.24) !important;
    -barlevel-active-background-color: #ffffff !important;
    -barlevel-active-border-color: #ffffff !important;
    -barlevel-border-width: 0px !important;
    -barlevel-border-color: transparent !important;
}

${(this._settings?.get_boolean('enable-dock-theme') ?? true) ? `
.dash-label,
.dash-label.bottom,
.dash-label.bottom.shrink {
    border-radius: 6px !important;
    background-color: ${isDark ? "rgba(36, 38, 42, 0.97)" : "rgba(188, 192, 200, 0.97)"} !important;
    background-gradient-direction: vertical !important;
    background-gradient-start: ${isDark ? "rgba(56, 60, 66, 0.97)" : "rgba(228, 231, 236, 0.97)"} !important;
    background-gradient-end: ${isDark ? "rgba(36, 38, 42, 0.97)" : "rgba(188, 192, 200, 0.97)"} !important;
    border: 1px solid ${isDark ? "rgba(255, 255, 255, 0.14)" : "rgba(0, 0, 0, 0.24)"} !important;
    color: ${isDark ? "#f2f2f5" : "#1c1d20"} !important;
    padding: 5px 13px !important;
    font-size: 15px !important;
    font-weight: 700 !important;
    box-shadow: none !important;
}
` : ''}
.slider { -barlevel-active-background-color: ${pal.end}; -barlevel-active-border-color: ${pal.border}; }

#overview .overview-tile .overview-icon > StBoxLayout,
#overview .overview-tile .overview-icon.overview-icon-with-label > StBoxLayout {
    padding-top: 6px !important;
}
#overview .overview-tile .overview-icon StIcon,
.app-folder-dialog .overview-tile .overview-icon StIcon {
    icon-shadow: 0 7px 18px rgba(0, 0, 0, 0.41) !important;
}
.app-folder-dialog .overview-tile .overview-icon StIcon {
    icon-size: 96px !important;
    width: 96px !important;
    height: 96px !important;
}
#overview .overview-tile,
#overview .overview-tile .overview-icon,
.app-folder-dialog .overview-tile,
.app-folder-dialog .overview-tile .overview-icon {
    padding-left: 2px !important;
    padding-right: 2px !important;
}
#overview .overview-tile .overview-icon StLabel,
#overview .app-folder .overview-icon StLabel,
.app-folder-dialog .overview-icon StLabel {
    color: #ffffff !important;
    font-size: 13px !important;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.36) !important;
}
#overview .overview-tile,
#overview .overview-tile:hover,
#overview .overview-tile:focus,
#overview .overview-tile:active,
#overview .overview-tile:checked,
#overview .overview-tile:selected,
#overview .overview-tile .overview-icon,
#overview .overview-tile:hover .overview-icon,
#overview .overview-tile:focus .overview-icon,
#overview .overview-tile:active .overview-icon,
#overview .overview-tile:checked .overview-icon,
#overview .overview-tile:selected .overview-icon,
.app-folder-dialog .overview-tile,
.app-folder-dialog .overview-tile:hover,
.app-folder-dialog .overview-tile:focus,
.app-folder-dialog .overview-tile:active,
.app-folder-dialog .overview-tile .overview-icon,
.app-folder-dialog .overview-tile:hover .overview-icon {
    background-color: transparent !important;
    background-image: none !important;
    border-color: transparent !important;
    box-shadow: none !important;
}
#overview .overview-tile.app-folder,
#overview .overview-tile.app-folder:hover,
#overview .overview-tile.app-folder:focus,
#overview .overview-tile.app-folder:active,
#overview .app-folder,
#overview .app-folder:hover,
StWidget .overview-tile.app-folder,
StWidget .app-folder {
    background-color: transparent !important;
    background-image: none !important;
    border: none !important;
    box-shadow: none !important;
}
#overview .overview-tile.app-folder .overview-icon,
#overview .overview-tile.app-folder:hover .overview-icon,
#overview .app-folder .overview-icon,
#overview .app-folder:hover .overview-icon,
StWidget .overview-tile.app-folder .overview-icon,
StWidget .app-folder .overview-icon {
    background-color: transparent !important;
    background-image: none !important;
    border: none !important;
    box-shadow: none !important;
}
#overview .overview-tile.app-folder .overview-icon > StBoxLayout > StBin,
#overview .app-folder .overview-icon > StBoxLayout > StBin,
StWidget .overview-tile.app-folder .overview-icon > StBoxLayout > StBin,
StWidget .app-folder .overview-icon > StBoxLayout > StBin {
    width: 82px !important;
    height: 82px !important;
    margin-top: 7px !important;
    margin-bottom: 7px !important;
    background-color: rgba(31, 34, 39, 0.96) !important;
    background-image: url("file://${themeDir}/osx-linen.png") !important;
    background-repeat: repeat !important;
    border: 3px solid #c2c8ce !important;
    border-radius: 19px !important;
    box-shadow: 0 3px 8px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.85), inset 0 -1px 0 rgba(0, 0, 0, 0.48) !important;
}
#overview .overview-tile.app-folder:hover .overview-icon > StBoxLayout > StBin,
#overview .overview-tile.app-folder:focus .overview-icon > StBoxLayout > StBin,
#overview .overview-tile.app-folder:active .overview-icon > StBoxLayout > StBin,
#overview .app-folder:hover .overview-icon > StBoxLayout > StBin {
    width: 82px !important;
    height: 82px !important;
    margin-top: 7px !important;
    margin-bottom: 7px !important;
    background-color: rgba(35, 38, 44, 0.96) !important;
    background-image: url("file://${themeDir}/osx-linen.png") !important;
    background-repeat: repeat !important;
    border: 3px solid #d4dae0 !important;
    border-radius: 19px !important;
    box-shadow: 0 4px 10px rgba(0, 0, 0, 0.60), inset 0 1px 0 rgba(255, 255, 255, 0.92), inset 0 -1px 0 rgba(0, 0, 0, 0.48) !important;
}
.app-folder-icon-box {
    width: 82px !important;
    height: 82px !important;
    background-color: rgba(31, 34, 39, 0.96) !important;
    background-image: url("file://${themeDir}/osx-linen.png") !important;
    background-repeat: repeat !important;
    border: 3px solid #c2c8ce !important;
    border-radius: 19px !important;
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.60), inset 0 1px 0 rgba(255, 255, 255, 0.85), inset 0 -1px 0 rgba(0, 0, 0, 0.48) !important;
}
.app-folder .app-folder-icon-box {
    width: 65px !important;
    height: 65px !important;
    background-color: transparent !important;
    background-image: none !important;
    border: none !important;
    box-shadow: none !important;
}
.gnomericks-osx-notch-fill {
    background-color: rgba(31, 34, 39, 0.96) !important;
    background-image: url("file://${themeDir}/osx-linen.png") !important;
    background-repeat: repeat !important;
}
.gnomericks-osx-notch-up {
    background-color: transparent !important;
    border-top: 1px solid rgba(255, 255, 255, 0.92) !important;
    border-left: 1px solid rgba(255, 255, 255, 0.92) !important;
    border-right: none !important;
    border-bottom: none !important;
}
.gnomericks-osx-notch-down {
    background-color: transparent !important;
    border-bottom: 1px solid rgba(255, 255, 255, 0.92) !important;
    border-right: 1px solid rgba(255, 255, 255, 0.92) !important;
    border-top: none !important;
    border-left: none !important;
}
.app-folder-dialog-container {
    padding: 0px !important;
    margin: 0px !important;
}
.app-folder-dialog-container.gnomericks-osx-drawer,
.app-folder-dialog,
.app-folder-dialog.gnomericks-osx-drawer,
.app-folder-dialog-container.gnomericks-osx-drawer {
    width: ${stageW}px !important;
    min-width: ${stageW}px !important;
    max-width: ${stageW}px !important;
    background-color: rgba(31, 34, 39, 0.96) !important;
    background-image: url("file://${themeDir}/osx-linen.png") !important;
    background-repeat: repeat !important;
    border-top: 1px solid rgba(255, 255, 255, 0.72) !important;
    border-bottom: 2px solid rgba(255, 255, 255, 0.72) !important;
    border-left: none !important;
    border-right: none !important;
    border-radius: 0px !important;
    padding: 0px !important;
    box-shadow: none !important;
}
.app-folder-dialog-container.gnomericks-osx-drawer > .app-folder-dialog {
    background-color: transparent !important;
    background-image: none !important;
    border-top: none !important;
    border-bottom: none !important;
}
.app-folder-dialog > *,
.app-folder-dialog > StBoxLayout,
.app-folder-dialog .folder-view,
.app-folder-dialog StScrollView {
    background-color: transparent !important;
    background-image: none !important;
    border: none !important;
    box-shadow: none !important;
    padding: 0px !important;
    spacing: 4px !important;
}
.app-folder-dialog .page-navigation-hint {
    opacity: 0 !important;
    width: 0px !important;
    min-width: 0px !important;
    max-width: 0px !important;
    margin: 0px !important;
    padding: 0px !important;
}
.app-folder-dialog .icon-grid {
    padding: 0px 56px 12px 56px !important;
    width: ${stageW}px !important;
    min-width: ${stageW}px !important;
    max-width: ${stageW}px !important;
}
.app-folder-dialog .edit-folder-button {
    width: 0px !important;
    height: 0px !important;
    min-width: 0px !important;
    padding: 0px !important;
    margin: 0px !important;
    border: none !important;
    opacity: 0 !important;
}
.app-folder-dialog .folder-name-container {
    padding: 8px 0 0 0 !important;
}
.app-folder-dialog .folder-name-container .folder-name-label,
.app-folder-dialog .folder-name-container .folder-name-entry {
    font-size: 15px !important;
    font-weight: 700 !important;
    color: #ffffff !important;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.75) !important;
}
.app-folder-dialog .folder-name-container .edit-folder-button {
    width: 0px !important;
    min-width: 0px !important;
    padding: 0px !important;
    margin: 0px !important;
    opacity: 0 !important;
}
.page-navigation-arrow,
.page-navigation-arrow:hover,
.page-navigation-arrow:active,
.page-navigation-arrow:focus {
    background-color: transparent !important;
    background-image: none !important;
    border: none !important;
    box-shadow: none !important;
}
.page-navigation-arrow > StIcon {
    color: rgba(255, 255, 255, 0.78) !important;
    icon-shadow: 0 2px 6px rgba(0, 0, 0, 0.55) !important;
}
.page-navigation-arrow:hover > StIcon {
    color: #ffffff !important;
}
.page-indicators {
    padding-left: 0px !important;
    padding-right: 0px !important;
    margin-left: 0px !important;
    margin-right: 0px !important;
}
.page-indicators .page-indicator {
    padding: 4px 6px !important;
    margin: 0px !important;
}
#overview .search-section .overview-tile,
#overview .search-section .overview-tile:hover,
#overview .search-section .grid-search-results .overview-tile,
#overview .search-section .grid-search-results .overview-tile:hover {
    background-color: transparent !important;
    background-image: none !important;
    border: 1.5px solid transparent !important;
    border-radius: 16px !important;
    box-shadow: none !important;
}
#overview .search-section .overview-tile:focus,
#overview .search-section .overview-tile:selected,
#overview .search-section .overview-tile:checked,
#overview .search-section .grid-search-results .overview-tile:focus,
#overview .search-section .grid-search-results .overview-tile:selected,
#overview .search-section .grid-search-results .overview-tile:checked {
    background-color: rgba(255, 255, 255, 0.16) !important;
    background-image: none !important;
    border: 1.5px solid rgba(255, 255, 255, 0.72) !important;
    border-radius: 16px !important;
    box-shadow: none !important;
}
#overview .search-section .search-section-content {
    background-color: rgba(31, 34, 39, 0.94) !important;
    background-image: url("file://${themeDir}/osx-linen.png") !important;
    background-repeat: repeat !important;
    border: 1px solid rgba(255, 255, 255, 0.24) !important;
    border-radius: 14px !important;
    box-shadow: none !important;
}
#overview .search-section .list-search-result:hover,
#overview .search-section .list-search-result:focus,
#overview .search-section .list-search-result:selected {
    background-color: rgba(255, 255, 255, 0.14) !important;
    border-radius: 8px !important;
}
#overview .search-entry,
#overview .search-entry:hover,
#overview .search-entry:focus,
#overview .search-entry:active,
#overview .search-entry:insensitive {
    width: 240px !important;
    min-width: 240px !important;
    max-width: 240px !important;
    height: 28px !important;
    min-height: 28px !important;
    max-height: 28px !important;
    margin-top: 18px !important;
    margin-bottom: 4px !important;
    padding: 2px 10px !important;
    border-radius: 14px !important;
    background-color: rgba(18, 22, 28, 0.25) !important;
    background-image: none !important;
    border: 1px solid rgba(0, 0, 0, 0.36) !important;
    box-shadow: inset 0 1px 3px rgba(0, 0, 0, 0.65), 0 1px 0 rgba(255, 255, 255, 0.22) !important;
    font-size: 13px !important;
    color: #ffffff !important;
}
#overview .search-entry StLabel.hint-text {
    color: rgba(255, 255, 255, 0.55) !important;
    font-size: 13px !important;
}
#overview .search-entry .search-entry-icon {
    icon-size: 13px !important;
    color: rgba(255, 255, 255, 0.72) !important;
}
`;
        this._accentFile.replace_contents(css, null, false, Gio.FileCreateFlags.NONE, null);
    }

    sync() {
        const enabled = this._settings?.get_boolean('enable-shell-theme') ?? false;
        const appearance = this._settings?.get_string('panel-appearance') || 'solid';
        const isDark = this._resolveIsDark();
        const theme = St.ThemeContext.get_for_stage(global.stage)?.get_theme();
        if (!theme)
            return;

        this._syncBlurActor(enabled, appearance);
        const targetFile = enabled ? (isDark ? this._darkFile : this._lightFile) : null;

        if (this._activeFile && this._activeFile !== targetFile) {
            theme.unload_stylesheet(this._activeFile);
            this._activeFile = null;
        }
        if (this._accentLoaded) {
            theme.unload_stylesheet(this._accentFile);
            this._accentLoaded = false;
        }
        if (targetFile) {
            if (this._activeFile !== targetFile) {
                theme.load_stylesheet(targetFile);
                this._activeFile = targetFile;
            }
            this._writeAccentCss(isDark, appearance);
            theme.load_stylesheet(this._accentFile);
            this._accentLoaded = true;
        }
    }

    destroy() {
        for (const [obj, id] of [
            [this._settings, this._enableSigId],
            [this._settings, this._variantSigId],
            [this._settings, this._appSigId],
            [this._ifaceSettings, this._ifaceSigId],
            [this._ifaceSettings, this._accentSigId],
            [this._bgSettings, this._bgUriId],
            [this._bgSettings, this._bgUriDarkId],
            [Main.layoutManager, this._startupId],
        ]) {
            if (obj && id)
                obj.disconnect(id);
        }
        this._destroyBlurActor();
        const theme = St.ThemeContext.get_for_stage(global.stage)?.get_theme();
        if (theme) {
            if (this._accentLoaded && this._accentFile)
                theme.unload_stylesheet(this._accentFile);
            if (this._activeFile)
                theme.unload_stylesheet(this._activeFile);
        }
        this._accentFile = null;
        this._lightFile = null;
        this._darkFile = null;
        this._bgSettings = null;
        this._ifaceSettings = null;
        this._settings = null;
    }
}
