import Shell from 'gi://Shell';
import Clutter from 'gi://Clutter';
import St from 'gi://St';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';

const DOT_Y_OFFSET = 3;
const LABEL_DOWN_SHIFT = 11;
const NO_BOUNCE_IDS = new Set([
    'org.gnome.Shell.Extensions.Kiwi.Launchpad.desktop',
]);

export class DockBehavior {
    constructor(container, SeparatorRendererClass, settings) {
        this._container = container;
        this._SeparatorRenderer = SeparatorRendererClass;
        this._settings = settings;
        this._settingsId = 0;
        this._rescanTimers = [];
        this._wiredItems = new Map();
        this._separators = new Map();
        this._boxSignals = [];
        this._dash = this._findInSubtree(this._container, n => n.get_name?.() === 'dash');
        this._dtdSettings = this._loadDashToDockSettings();
        this._origAvailableIconSizes = null;
        this._isDark = false;

        this._applySmoothAndMaxSize();
        this._scanAndWire();

        if (this._settings) {
            this._settingsId = this._settings.connect('changed::max-icon-size', () => {
                this._applySmoothAndMaxSize();
            });
        }

        this._idleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idleId = 0;
            if (this._container) {
                this._dash = this._findInSubtree(this._container, n => n.get_name?.() === 'dash');
                this._applySmoothAndMaxSize();
                this._scanAndWire();
            }
            return GLib.SOURCE_REMOVE;
        });
        for (const delay of [800, 2000, 4000]) {
            this._rescanTimers.push(GLib.timeout_add(GLib.PRIORITY_DEFAULT, delay, () => {
                if (this._container) {
                    this._dash = this._findInSubtree(this._container, n => n.get_name?.() === 'dash');
                    this._applySmoothAndMaxSize();
                    this._scanAndWire();
                }
                return GLib.SOURCE_REMOVE;
            }));
        }
    }

    _loadDashToDockSettings() {
        const defaultSource = Gio.SettingsSchemaSource.get_default();
        const direct = defaultSource?.lookup('org.gnome.shell.extensions.dash-to-dock', true);
        if (direct)
            return new Gio.Settings({settings_schema: direct});
        const baseDirs = [
            GLib.build_filenamev([GLib.get_user_data_dir(), 'gnome-shell', 'extensions']),
            '/usr/share/gnome-shell/extensions',
        ];
        for (const base of baseDirs) {
            try {
                const dir = Gio.File.new_for_path(base);
                const enumerator = dir.enumerate_children('standard::name,standard::type', Gio.FileQueryInfoFlags.NONE, null);
                let info;
                while ((info = enumerator.next_file(null)) !== null) {
                    const schemaDir = GLib.build_filenamev([base, info.get_name(), 'schemas']);
                    try {
                        const source = Gio.SettingsSchemaSource.new_from_directory(schemaDir, defaultSource, false);
                        const schema = source.lookup('org.gnome.shell.extensions.dash-to-dock', true);
                        if (schema)
                            return new Gio.Settings({settings_schema: schema});
                    } catch (_e) {}
                }
            } catch (_e) {}
        }
        return null;
    }

    _applySmoothAndMaxSize() {
        const maxSz = this._settings ? this._settings.get_int('max-icon-size') : 48;
        if (!this._dtdSettings)
            this._dtdSettings = this._loadDashToDockSettings();
        if (this._dtdSettings) {
            try {
                if (this._dtdSettings.get_int('dash-max-icon-size') !== maxSz)
                    this._dtdSettings.set_int('dash-max-icon-size', maxSz);
            } catch (_e) {}
        } else {
            try {
                GLib.spawn_command_line_async(`dconf write /org/gnome/shell/extensions/dash-to-dock/dash-max-icon-size ${maxSz}`);
            } catch (_e) {}
        }
        if (this._dash && Array.isArray(this._dash._availableIconSizes)) {
            if (!this._origAvailableIconSizes)
                this._origAvailableIconSizes = [...this._dash._availableIconSizes];
            if (typeof this._dash.setIconSize === 'function')
                this._dash.setIconSize(maxSz);
            const buildSizes = () => {
                const curMax = this._settings ? this._settings.get_int('max-icon-size') : maxSz;
                const list = [];
                for (let s = 24; s <= curMax; s += 2)
                    list.push(s);
                if (list.length === 0 || list[list.length - 1] !== curMax)
                    list.push(curMax);
                return list;
            };
            this._dash._availableIconSizes = buildSizes();
            if (!this._dash._gnomericksOrigAdjust && typeof this._dash._adjustIconSize === 'function') {
                this._dash._gnomericksOrigAdjust = this._dash._adjustIconSize;
                this._dash._adjustIconSize = (...args) => {
                    if (!this._dash) return;
                    this._dash._availableIconSizes = buildSizes();
                    if (typeof this._dash._maxWidth === 'number' && global.stage?.width)
                        this._dash._maxWidth = Math.max(this._dash._maxWidth, global.stage.width - 16);
                    return this._dash._gnomericksOrigAdjust.apply(this._dash, args);
                };
            }
            if (this._dash._box) {
                this._dash._box.spacing = 0;
                this._dash._box.x_expand = false;
            }
            if (this._dash._box)
                this._dash._box.spacing = 1;
            if (typeof this._dash._adjustIconSize === 'function')
                this._dash._adjustIconSize();
            const refreshAll = () => {
                for (const [item, st] of this._wiredItems.entries()) {
                    try {
                        if (st.button?.app) {
                            const iconActor = this._findInSubtree(st.button, n => n instanceof St.Icon);
                            if (iconActor && iconActor.width >= 20)
                                item.width = iconActor.width + 2;
                        }
                        st.button?._mavericksSyncRefl?.();
                    } catch (_e) {}
                }
            };
            refreshAll();
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 60, () => {
                refreshAll();
                return GLib.SOURCE_REMOVE;
            });
        }
    }
    setDarkMode(isDark) {
        this._isDark = isDark;
        for (const state of this._separators.values())
            state.renderer?.setDarkMode?.(isDark);
    }

    _scanAndWire() {
        const stack = [this._container];
        while (stack.length > 0) {
            const actor = stack.pop();

            if (actor.has_style_class_name?.('dash-separator')) {
                this._wireSeparator(actor);
                continue;
            }

            if (actor.has_style_class_name?.('dash-item-container')) {
                this._wireItem(actor);
                const parent = actor.get_parent();
                if (parent && !this._boxSignals.some(s => s.box === parent)) {
                    const addedId = parent.connect('child-added', (_box, child) => {
                        if (child.has_style_class_name?.('dash-item-container'))
                            this._wireItem(child);
                        else if (child.has_style_class_name?.('dash-separator'))
                            this._wireSeparator(child);
                    });
                    const destroyId = parent.connect('destroy', () => {
                        this._boxSignals = this._boxSignals.filter(s => s.box !== parent);
                    });
                    this._boxSignals.push({box: parent, addedId, destroyId});
                }
                continue;
            }

            for (const child of actor.get_children())
                stack.push(child);
        }
    }

    _wireSeparator(sep) {
        if (this._separators.has(sep) || !this._SeparatorRenderer)
            return;
        const renderer = new this._SeparatorRenderer(sep, this._isDark);
        const destroyId = sep.connect('destroy', () => {
            this._separators.delete(sep);
        });
        this._separators.set(sep, {renderer, destroyId});
    }

    _findInSubtree(root, predicate) {
        const stack = [root];
        while (stack.length > 0) {
            const node = stack.pop();
            if (predicate(node))
                return node;
            for (const child of node.get_children())
                stack.push(child);
        }
        return null;
    }

    _wireItem(itemContainer) {
        if (this._wiredItems.has(itemContainer))
            return;

        const button = itemContainer.child;
        if (!button)
            return;

        const signals = [];
        const connectSig = (obj, sig, fn) => {
            const id = obj.connect(sig, fn);
            signals.push({obj, id});
        };

        connectSig(button, 'notify::hover', () => {
            if (button.hover) {
                if (this._dash) {
                    this._dash._labelShowing = true;
                    if (this._dash._showLabelTimeoutId) {
                        GLib.source_remove(this._dash._showLabelTimeoutId);
                        this._dash._showLabelTimeoutId = 0;
                    }
                }
                if (itemContainer.label) {
                    if (itemContainer._labelText)
                        itemContainer.label.set_text(itemContainer._labelText);
                    itemContainer.label.show();
                }
                if (typeof itemContainer.showLabel === 'function')
                    itemContainer.showLabel();
                if (itemContainer.label)
                    itemContainer.label.y += (LABEL_DOWN_SHIFT - 6);
            } else {
                if (typeof itemContainer.hideLabel === 'function')
                    itemContainer.hideLabel();
            }
        });
        let origUpdateDotStyle = null;
        if (typeof button._updateDotStyle === 'function') {
            origUpdateDotStyle = button._updateDotStyle;
            button._updateDotStyle = function (...args) {
                origUpdateDotStyle.apply(this, args);
                if (this._dot)
                    this._dot.translation_y = DOT_Y_OFFSET;
            };
        }
        const dot = button._dot || this._findInSubtree(button, n =>
            n.has_style_class_name?.('app-grid-running-dot') ||
            n.has_style_class_name?.('app-well-app-running-dot')
        );
        if (dot)
            dot.translation_y = DOT_Y_OFFSET;

        let origAnimateLaunch = null;
        if (typeof button.animateLaunch === 'function') {
            origAnimateLaunch = button.animateLaunch;
            button.animateLaunch = () => {};
        }
        let origIconZoomOut = null;
        if (button.icon && typeof button.icon.animateZoomOut === 'function') {
            origIconZoomOut = button.icon.animateZoomOut;
            button.icon.animateZoomOut = () => {};
        }

        // Лёгкое GPU-отражение иконки на поверхности стеклянной полки (без сбоев offscreen-буфера на 56px+)
        let reflectionClone = null;
        try {
            const srcIcon = this._findInSubtree(button, n => n instanceof St.Icon);
            if (srcIcon) {
                itemContainer.clip_to_allocation = false;
                if (this._dash)
                    this._dash.clip_to_allocation = true;

                const clone = new Clutter.Clone({
                    source: srcIcon,
                    reactive: false,
                    opacity: 48,
                });
                clone.set_pivot_point(0.5, 1.0);
                clone.scale_y = -0.45;
                clone.translation_y = Math.round((srcIcon.height || 48) * 0.08);

                clone.add_constraint(new Clutter.BindConstraint({
                    source: srcIcon,
                    coordinate: Clutter.BindCoordinate.ALL,
                }));

                try {
                    clone.add_effect(new Clutter.DesaturateEffect({factor: 0.25}));
                    if (Clutter.BlurEffect)
                        clone.add_effect(new Clutter.BlurEffect({radius: 3}));
                } catch (_e) {}

                const syncRefl = () => {
                    try {
                        const curIcon = this._findInSubtree(button, n => n instanceof St.Icon);
                        if (!clone || !curIcon) return;
                        if (clone.get_source() !== curIcon) {
                            clone.set_source(curIcon);
                            clone.clear_constraints();
                            clone.add_constraint(new Clutter.BindConstraint({
                                source: curIcon,
                                coordinate: Clutter.BindCoordinate.ALL,
                            }));
                        }
                        clone.translation_y = Math.round((curIcon.height || 48) * 0.08);
                        curIcon.queue_redraw();
                        clone.queue_redraw();
                    } catch (_e) {}
                };

                GLib.timeout_add(GLib.PRIORITY_DEFAULT, 100, () => {
                    syncRefl();
                    return GLib.SOURCE_REMOVE;
                });

                connectSig(button, 'notify::allocation', syncRefl);
                if (button.icon)
                    connectSig(button.icon, 'notify::allocation', syncRefl);
                button.insert_child_below(clone, null);
                reflectionClone = clone;
                button._mavericksSyncRefl = syncRefl;
            }
        } catch (_e) {
            reflectionClone = null;
        }

        const darkenEffect = new Clutter.BrightnessContrastEffect();
        darkenEffect.set_brightness(-0.25);
        darkenEffect.enabled = false;
        button.add_effect(darkenEffect);

        let wasPressed = false;
        connectSig(button, 'notify::pressed', () => {
            darkenEffect.enabled = button.pressed;
            if (button.pressed) {
                wasPressed = true;
            } else if (wasPressed) {
                wasPressed = false;
                const app = button.app;
                const appId = app?.get_id?.() || '';
                const hasFocused = app?.get_windows?.().some(w => w.has_focus()) ?? false;
                if (app && !NO_BOUNCE_IDS.has(appId) && !hasFocused) {
                    const currentIcon = this._findInSubtree(button, n => n instanceof St.Icon) || button;
                    this._bounceIcon(currentIcon, app);
                }
            }
        });

        // Железно держим плотный spacing только для иконок приложений (не трогаем папки Kiwi и корзину)
        const syncItemWidth = () => {
            try {
                if (!button.app) {
                    itemContainer.set_width(-1);
                    return;
                }
                const iconActor = this._findInSubtree(button, n => n instanceof St.Icon);
                if (iconActor && iconActor.width >= 20)
                    itemContainer.width = iconActor.width + 2;
            } catch (_e) {}
        };
        syncItemWidth();
        const stIconForWidth = this._findInSubtree(button, n => n instanceof St.Icon);
        if (stIconForWidth)
            connectSig(stIconForWidth, 'notify::width', syncItemWidth);
        connectSig(button, 'notify::allocation', syncItemWidth);

        const destroyId = itemContainer.connect('destroy', () => {
            this._wiredItems.delete(itemContainer);
        });

        this._wiredItems.set(itemContainer, {
            signals,
            destroyId,
            button,
            darkenEffect,
            dot,
            origUpdateDotStyle,
            origAnimateLaunch,
            origIconZoomOut,
            reflectionClone,
        });
    }

    _bounceIcon(actor, app) {
        if (!actor || actor._isBouncing)
            return;
        actor._isBouncing = true;

        let bouncesLeft = 3;
        const doJump = () => {
            if (!actor || bouncesLeft <= 0 || app.get_n_windows() > 0) {
                if (actor) {
                    actor.translation_y = 0;
                    actor._isBouncing = false;
                }
                return;
            }
            bouncesLeft--;
            actor.ease({
                translation_y: -16,
                duration: 210,
                mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                onComplete: () => {
                    actor.ease({
                        translation_y: 0,
                        duration: 210,
                        mode: Clutter.AnimationMode.EASE_IN_QUAD,
                        onComplete: doJump,
                    });
                },
            });
        };
        doJump();
    }

    _unwireItem(itemContainer) {
        const state = this._wiredItems.get(itemContainer);
        if (!state)
            return;
        this._wiredItems.delete(itemContainer);

        for (const {obj, id} of state.signals) {
            try {
                obj.disconnect(id);
            } catch (_e) {}
        }
        try {
            if (state.destroyId)
                itemContainer.disconnect(state.destroyId);
        } catch (_e) {}
        try {
            if (state.button) {
                if (state.origUpdateDotStyle)
                    state.button._updateDotStyle = state.origUpdateDotStyle;
                if (state.origAnimateLaunch)
                    state.button.animateLaunch = state.origAnimateLaunch;
                if (state.button.icon && state.origIconZoomOut)
                    state.button.icon.animateZoomOut = state.origIconZoomOut;
                if (state.darkenEffect)
                    state.button.remove_effect(state.darkenEffect);
            }
            if (state.dot)
                state.dot.translation_y = 0;
            if (state.button) delete state.button._mavericksSyncRefl;
            if (state.reflectionClone)
                state.reflectionClone.destroy();
        } catch (_e) {}
    }

    destroy() {
        if (this._idleId) {
            GLib.source_remove(this._idleId);
            this._idleId = 0;
        }
        for (const id of this._rescanTimers || []) {
            GLib.source_remove(id);
        }
        this._rescanTimers = [];
        if (this._settings && this._settingsId) {
            try {
                this._settings.disconnect(this._settingsId);
            } catch (_e) {}
            this._settingsId = 0;
        }
        this._settings = null;
        this._dtdSettings = null;
        if (this._dash && this._origAvailableIconSizes) {
            try {
                this._dash._availableIconSizes = this._origAvailableIconSizes;
            } catch (_e) {}
        }
        if (this._dash && this._dash._gnomericksOrigAdjust) {
            try {
                this._dash._adjustIconSize = this._dash._gnomericksOrigAdjust;
                delete this._dash._gnomericksOrigAdjust;
            } catch (_e) {}
        }
        for (const {box, addedId, destroyId} of this._boxSignals) {
            try {
                box.disconnect(addedId);
                box.disconnect(destroyId);
            } catch (_e) {}
        }
        this._boxSignals = [];

        for (const item of Array.from(this._wiredItems.keys()))
            this._unwireItem(item);

        for (const [sep, state] of this._separators.entries()) {
            try {
                sep.disconnect(state.destroyId);
                state.renderer.destroy();
            } catch (_e) {}
        }
        this._separators.clear();
        this._dash = null;
        this._container = null;
    }
}
