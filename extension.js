import Cairo from 'gi://cairo';
import * as Background from 'resource:///org/gnome/shell/ui/background.js';
import Shell from 'gi://Shell';
import Meta from 'gi://Meta';
import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import Pango from 'gi://Pango';
import Gio from 'gi://Gio';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import {PatchRegistry} from './patchRegistry.js';

const DOCK_CLASS = 'mavericks-dock-active';
const PANEL_CLASSES = new Array('mavericks-panel-compact');

export default class GnomericksExtension extends Extension {
    async enable() {
        const modShelf = await import('./shelfRenderer.js');
        const modDock = await import('./dockBehavior.js');
        const modBtns = await import('./gtkButtonsManager.js');
        const modShellTheme = await import('./shellThemeManager.js');

        this._ShelfRenderer = modShelf.ShelfRenderer;
        this._SeparatorRenderer = modShelf.SeparatorRenderer;
        this._DockBehavior = modDock.DockBehavior;
        this._attachedDocks = new Map();

        this._settings = this.getSettings();
        this._patches = new PatchRegistry();
        this._buttonsMgr = new modBtns.GtkButtonsManager(this.path, this._settings);
        this._shellThemeMgr = new modShellTheme.ShellThemeManager(this.path, this._settings);
        this._ifaceSettings = new Gio.Settings({schema_id: 'org.gnome.desktop.interface'});

        this._themeSigId = this._settings.connect('changed::shelf-theme', () => this._syncTheme());
        this._dockEnableSigId = this._settings.connect('changed::enable-dock-theme', () => this._syncDockEnabled());
        this._panelSigId = this._settings.connect('changed::panel-size', () => this._syncPanelSize());
        this._wsGridSigId = this._settings.connect('changed::disable-workspaces-in-app-grid', () => { this._layoutMgr?._cachedWorkspaceBoxes?.clear(); this._layoutMgr?.layout_changed(); this._syncAppGridWorkspaces(); });
        this._hidePanelGridSigId = this._settings.connect('changed::hide-panel-in-app-grid', () => this._syncAppGridWorkspaces());
        this._overviewBgSigId = this._settings.connect('changed::overview-background', () => this._syncOverviewBackground());
        this._shellThemeSigId = this._settings.connect('changed::enable-shell-theme', () => {
            this._syncOverviewBackground();
            if (Main.overview.searchEntry && this._origSearchHintText !== undefined)
                Main.overview.searchEntry.hint_text = this._settings.get_boolean('enable-shell-theme') ? GLib.dgettext('gnome-shell', 'Search') : this._origSearchHintText;
            if (this._settings.get_boolean('enable-shell-theme'))
                this._bindAppGridHoverHighlight();
        });
                this._monitorsBgSigId = Main.layoutManager.connect('monitors-changed', () => this._syncOverviewBackground());
        this._ifaceSigId = this._ifaceSettings.connect('changed::color-scheme', () => this._syncTheme());

        const self = this;

        const controls = Main.overview._overview.controls;
        this._layoutMgr = controls.layoutManager;
        this._origComputeBox = this._layoutMgr._computeWorkspacesBoxForState;
        this._origVfuncAllocate = this._layoutMgr.vfunc_allocate;
        this._layoutMgr.vfunc_allocate = function (container, box) {
            const minTop = Main.layoutManager?.panelBox?.height || 26;
            if (this._workAreaBox && this._workAreaBox.y1 < minTop)
                this._workAreaBox.y1 = minTop;
            return self._origVfuncAllocate.call(this, container, box);
        };

        this._layoutMgr._computeWorkspacesBoxForState = function (state, box, searchHeight, dashHeight, thumbnailsHeight, spacing) {
            const res = self._origComputeBox.call(this, state, box, searchHeight, dashHeight, thumbnailsHeight, spacing);
            const disableInAppGrid = self._settings?.get_boolean('disable-workspaces-in-app-grid') ?? false;
            if (disableInAppGrid && state === 2) {
                res.set_size(res.get_width(), 0);
            }
            return res;
        };



        this._stateAdj = controls._stateAdjustment;
        this._wsDisplay = controls._workspacesDisplay;
        this._searchEntryBin = Main.overview.searchEntry?.get_parent?.() || controls._searchEntryBin;
        if (Main.overview.searchEntry) {
            this._origSearchHintText = Main.overview.searchEntry.hint_text;
            if (this._settings.get_boolean('enable-shell-theme')) Main.overview.searchEntry.hint_text = GLib.dgettext('gnome-shell', 'Search');
        }
        this._stateSigId = this._stateAdj.connect('notify::value', () => this._syncAppGridWorkspaces());
        this._overviewHiddenSigId = Main.overview.connect('hidden', () => this._syncAppGridWorkspaces());

        this._syncPanelSize();
        this._setDateMenuExtrasVisible(false);
        this._setupMavericksOsd();
        this._setupThemeScheduler();
        if (this._settings.get_boolean('enable-dock-theme'))
            this._setupDockTooltipPointers();
        this._fixAppMenuEllipsize();
        this._setupPanelShadowWatcher();
        if (Main.messageTray?._bannerBin) {
            this._origBannerXAlign = Main.messageTray._bannerBin.get_x_align();
            Main.messageTray._bannerBin.set_x_align(Clutter.ActorAlign.END);
            Main.messageTray.clip_to_allocation = false;
            Main.messageTray._bannerBin.clip_to_allocation = false;
            this._bannerAddedId = Main.messageTray._bannerBin.connect('child-added', (_bin, actor) => {
                try {
                    if (Clutter.DropShadowEffect && !actor.get_effect('gnomericks-drop-shadow')) {
                        const fx = new Clutter.DropShadowEffect({
                            offset_x: 0,
                            offset_y: 4,
                            blur_radius: 10,
                            color: new Clutter.Color({red: 0, green: 0, blue: 0, alpha: 95}),
                        });
                        actor.add_effect_with_name('gnomericks-drop-shadow', fx);
                    }
                } catch (_e) {}
            });
        }
        Main.panel?.statusArea?.keyboard?.add_style_class_name?.('gnomericks-kbd-indicator');
        this._syncAppGridWorkspaces();
        this._syncOverviewBackground();
        this._appGridShadowShowingId = Main.overview.connect('showing', () => { this._bindAppGridHoverHighlight(); GLib.timeout_add(GLib.PRIORITY_DEFAULT, 180, () => { this._bindAppGridHoverHighlight(); return GLib.SOURCE_REMOVE; }); });
        this._bindAppGridHoverHighlight();

        this._actorAddedId = Main.uiGroup.connect('child-added', (_group, actor) => {
            if (this._isDockContainer(actor))
                this._attachToDock(actor);
            if (Main.overview?.visible)
                this._bindAppGridHoverHighlight();
        });

        if (this._settings.get_boolean('enable-dock-theme')) {
            for (const child of Main.uiGroup.get_children()) {
                if (this._isDockContainer(child))
                    this._attachToDock(child);
            }
        }
    }

    disable() {
        if (this._actorAddedId) {
            Main.uiGroup.disconnect(this._actorAddedId);
            this._actorAddedId = null;
        }
        if (this._stateAdj && this._stateSigId) {
            this._stateAdj.disconnect(this._stateSigId);
            this._stateSigId = null;
        }
        if (this._settings && this._themeSigId) {
            this._settings.disconnect(this._themeSigId);
            this._themeSigId = null;
        }
        if (this._settings && this._dockEnableSigId) {
            this._settings.disconnect(this._dockEnableSigId);
            this._dockEnableSigId = null;
        }
        if (this._settings && this._panelSigId) {
            this._settings.disconnect(this._panelSigId);
            this._panelSigId = null;
        }
        if (this._settings && this._wsGridSigId) {
            this._settings.disconnect(this._wsGridSigId);
            this._wsGridSigId = null;
        }
        if (this._ifaceSettings && this._ifaceSigId) {
            this._ifaceSettings.disconnect(this._ifaceSigId);
            this._ifaceSigId = null;
        }

        if (this._layoutMgr && this._origComputeBox) {
            this._layoutMgr._computeWorkspacesBoxForState = this._origComputeBox;
            this._origComputeBox = null;
        }
        if (this._wsDisplay)
            this._wsDisplay.opacity = 255;

        this._layoutMgr?._cachedWorkspaceBoxes?.clear();
        this._layoutMgr?.layout_changed();

        if (this._winCreatedId) {
            global.display.disconnect(this._winCreatedId);
            this._winCreatedId = null;
        }
        if (this._restackedId) {
            global.display.disconnect(this._restackedId);
            this._restackedId = null;
        }
        if (this._wsShadowTimerId) {
            GLib.source_remove(this._wsShadowTimerId);
            this._wsShadowTimerId = null;
        }
        if (this._wsChangedId) {
            global.workspace_manager.disconnect(this._wsChangedId);
            this._wsChangedId = null;
        }
        if (this._trackedWins) {
            for (const win of Array.from(this._trackedWins.keys()))
                this._untrackWin(win);
            this._trackedWins = null;
        }
        if (Main.messageTray?._bannerBin && this._origBannerXAlign !== undefined) {
            if (this._bannerAddedId) {
                Main.messageTray._bannerBin.disconnect(this._bannerAddedId);
                this._bannerAddedId = null;
            }
            Main.messageTray._bannerBin.set_x_align(this._origBannerXAlign);
            Main.messageTray.clip_to_allocation = true;
            Main.messageTray._bannerBin.clip_to_allocation = true;
            this._origBannerXAlign = undefined;
        }
        Main.layoutManager?.panelBox?.remove_style_class_name?.('gnomericks-panel-no-shadow');

        Main.panel?.statusArea?.keyboard?.remove_style_class_name?.('gnomericks-kbd-indicator');
        if (this._hidePanelGridSigId && this._settings) { try { this._settings.disconnect(this._hidePanelGridSigId); } catch (_e) {} this._hidePanelGridSigId = null; }
        if (this._overviewBgSigId && this._settings) { try { this._settings.disconnect(this._overviewBgSigId); } catch (_e) {} this._overviewBgSigId = null; }
        if (this._shellThemeSigId && this._settings) { try { this._settings.disconnect(this._shellThemeSigId); } catch (_e) {} this._shellThemeSigId = null; }
                if (this._monitorsBgSigId) { try { Main.layoutManager.disconnect(this._monitorsBgSigId); } catch (_e) {} this._monitorsBgSigId = null; }
        if (this._appGridShadowShowingId) { try { Main.overview.disconnect(this._appGridShadowShowingId); } catch (_e) {} this._appGridShadowShowingId = null; }
        this._patches?.restore();
        this._restoreOverviewBackground();
        if (this._overviewHiddenSigId) { try { Main.overview.disconnect(this._overviewHiddenSigId); } catch (_e) {} this._overviewHiddenSigId = null; }
        if (Main.layoutManager?.panelBox) { Main.layoutManager.panelBox.opacity = 255; Main.layoutManager.panelBox.translation_y = 0; Main.layoutManager.panelBox.visible = true; }
        if (Main.overview.searchEntry && this._origSearchHintText !== undefined) {
            Main.overview.searchEntry.hint_text = this._origSearchHintText;
            this._origSearchHintText = undefined;
        }
        const sb = Main.overview.searchEntry?.get_parent?.() || this._searchEntryBin;
        if (sb) sb.translation_y = 0;
        this._searchEntryBin = null;
        this._wsDisplay = null;
        if (this._layoutMgr && this._origVfuncAllocate) {
            this._layoutMgr.vfunc_allocate = this._origVfuncAllocate;
            this._origVfuncAllocate = null;
        }
        this._layoutMgr = null;
        this._stateAdj = null;
        this._restoreDockTooltipPointers();
        this._restoreThemeScheduler();
        this._restoreOsd();
        this._setDateMenuExtrasVisible(true);
        this._shellThemeMgr?.destroy();
        this._shellThemeMgr = null;
        this._buttonsMgr?.destroy();
        this._buttonsMgr = null;
        this._settings = null;
        this._ifaceSettings = null;

        const appMenuLabel = Main.panel?.statusArea?.appMenu?._label;
        if (appMenuLabel) {
            if (this._appMenuLabelSigId) {
                appMenuLabel.disconnect(this._appMenuLabelSigId);
                this._appMenuLabelSigId = null;
            }
            if (this._appMenuStyleSigId) {
                appMenuLabel.disconnect(this._appMenuStyleSigId);
                this._appMenuStyleSigId = null;
            }
            if (this._appMenuEllipsizeSigId) {
                appMenuLabel.clutter_text.disconnect(this._appMenuEllipsizeSigId);
                this._appMenuEllipsizeSigId = null;
            }
            appMenuLabel.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        }

        for (const cls of PANEL_CLASSES) {
            Main.panel.remove_style_class_name(cls);
            Main.layoutManager?.panelBox?.remove_style_class_name?.(cls);
        }

        if (this._attachedDocks) {
            for (const entry of this._attachedDocks.entries()) {
                const container = entry.at(0);
                const state = entry.at(1);
                try {
                    state.behavior?.destroy();
                    state.renderer?.destroy();
                    if (state.destroyId)
                        container.disconnect(state.destroyId);
                    container.remove_style_class_name(DOCK_CLASS);
                } catch (_e) {}
            }
            this._attachedDocks.clear();
        }
    }

    _restoreOverviewBackground() {
        if (Main.overview?._overview) {
            Main.overview._overview.remove_style_class_name?.('gnomericks-overview-blur');
            Main.overview._overview.set_style(null);
        }
        Main.overview?._overview?._controls?.set_style?.(null);
        Main.layoutManager?.uiGroup?.set_style?.(null);
        if (this._ovBgManagers) {
            for (const mgr of this._ovBgManagers) {
                try { mgr.destroy(); } catch (_e) {}
            }
            this._ovBgManagers = null;
        }
        if (this._ovBgGroup) {
            try { this._ovBgGroup.destroy(); } catch (_e) {}
            this._ovBgGroup = null;
        }
    }

    _syncOverviewBackground() {
        const mode = this._settings?.get_string('overview-background') || 'default';
        if (this._appGridShadowShowingId) { try { Main.overview.disconnect(this._appGridShadowShowingId); } catch (_e) {} this._appGridShadowShowingId = null; }
        this._restoreOverviewBackground();
        if (!(this._settings?.get_boolean('enable-shell-theme') ?? true) || mode !== 'blurred')
            return;

        if (Main.overview?._overview) {
            Main.overview._overview.add_style_class_name?.('gnomericks-overview-blur');
            Main.overview._overview.set_style('background-color: transparent;');
        }
        Main.overview?._overview?._controls?.set_style?.('background-color: transparent;');
        Main.layoutManager?.uiGroup?.set_style?.('background-color: transparent;');

        this._ovBgGroup = new Meta.BackgroundGroup();
        this._ovBgGroup.add_constraint(new Clutter.BindConstraint({
            source: Main.layoutManager.overviewGroup,
            coordinate: Clutter.BindCoordinate.SIZE,
        }));
        this._ovBgManagers = [];

        const nMonitors = Main.layoutManager.monitors.length;
        for (let i = 0; i < nMonitors; i++) {
            const bgMgr = new Background.BackgroundManager({
                container: this._ovBgGroup,
                monitorIndex: i,
                controlPosition: false,
            });
            this._ovBgManagers.push(bgMgr);
        }

        try {
            const fx = new Shell.BlurEffect({
                brightness: 0.68,
                mode: Shell.BlurMode.ACTOR,
            });
            if ('radius' in fx)
                fx.radius = 28;
            else if ('sigma' in fx)
                fx.sigma = 22;
            this._ovBgGroup.add_effect_with_name('gnomericks-overview-blur', fx);
        } catch (_e) {}

        Main.layoutManager.overviewGroup.insert_child_at_index(this._ovBgGroup, 0);
    }

    _bindAppGridHoverHighlight(customRoot = null) {
        if (!(this._settings?.get_boolean('enable-shell-theme') ?? true))
            return;
        const root = customRoot || Main.layoutManager?.uiGroup || Main.overview?._overview;
        if (!root)
            return;
        const findInActor = (node, pred) => {
            if (!node)
                return null;
            if (pred(node))
                return node;
            let c = node.get_first_child?.();
            while (c) {
                const found = findInActor(c, pred);
                if (found)
                    return found;
                c = c.get_next_sibling?.();
            }
            return null;
        };
        const walk = (actor, inFolderDialog = false) => {
            if (!actor)
                return;
            if (actor.has_style_class_name?.('app-folder-dialog')) inFolderDialog = true;
            const name = actor.get_name?.() || '';
            if (name === 'dashtodockContainer' || name === 'dash' || actor.has_style_class_name?.('dash-item-container'))
                return;
            if (actor.has_style_class_name?.('overview-tile')) {
                const isFolder = actor.has_style_class_name?.('app-folder');
                if (isFolder)
                    this._patchFolderPreviewGrid(actor);
                if (isFolder && !actor._gnomericksGrid3x3) {
                    const getFolderApps = () => {
                        let appIds = actor._folder?.get_strv?.('apps') || [];
                        if (appIds.length === 0) {
                            try {
                                const rootFolders = new Gio.Settings({
                                    schema_id: 'org.gnome.desktop.app-folders',
                                    path: '/org/gnome/desktop/app-folders/',
                                });
                                const lbl = findInActor(actor, n => n instanceof St.Label)?.text || '';
                                for (const fid of rootFolders.get_strv('folder-children')) {
                                    const fSet = new Gio.Settings({
                                        schema_id: 'org.gnome.desktop.app-folders.folder',
                                        path: `/org/gnome/desktop/app-folders/folders/${fid}/`,
                                    });
                                    const rawName = fSet.get_string('name');
                                    const dispName = fSet.get_boolean('translate')
                                        ? (Shell.util_get_translated_folder_name?.(rawName) || rawName)
                                        : rawName;
                                    if (actor._id === fid || dispName === lbl || rawName === lbl) {
                                        appIds = fSet.get_strv('apps');
                                        break;
                                    }
                                }
                            } catch (_e) {}
                        }
                        const appSys = Shell.AppSystem.get_default();
                        return appIds.map(id => appSys.lookup_app(id)).filter(Boolean);
                    };
                    if (actor.icon) {
                        this._patches.own(actor.icon, '_createIcon', () => {
                            const layout = new Clutter.GridLayout({
                                row_homogeneous: true,
                                column_homogeneous: true,
                                row_spacing: 3,
                                column_spacing: 3,
                            });
                            const gridW = new St.Widget({
                                layout_manager: layout,
                                width: 65,
                                height: 65,
                                x_align: Clutter.ActorAlign.CENTER,
                                y_align: Clutter.ActorAlign.CENTER,
                                style_class: 'app-folder-icon',
                            });
                            const apps = getFolderApps();
                            const rtl = gridW.get_text_direction() === Clutter.TextDirection.RTL;
                            for (let i = 0; i < 9; i++) {
                                const bin = new St.Bin({ width: 18, height: 18 });
                                if (i < apps.length)
                                    bin.set_child(apps[i].create_icon_texture(18));
                                const col = rtl ? (2 - (i % 3)) : (i % 3);
                                const row = Math.floor(i / 3);
                                layout.attach(bin, col, row, 1, 1);
                            }
                            return gridW;
                        });
                        this._patches.own(actor, 'getDragActor', () => {
                            const box = new St.Bin({
                                width: 82,
                                height: 82,
                                style_class: 'app-folder-icon-box',
                                x_align: Clutter.ActorAlign.CENTER,
                                y_align: Clutter.ActorAlign.CENTER,
                            });
                            box.set_child(actor.icon._createIcon(82));
                            return box;
                        });
                    }
                    const folderGrid = findInActor(actor, n => n.layout_manager instanceof Clutter.GridLayout);
                    if (folderGrid) {
                        let appIds = actor._folder?.get_strv?.('apps') || [];
                        if (appIds.length === 0) {
                            try {
                                const rootFolders = new Gio.Settings({
                                    schema_id: 'org.gnome.desktop.app-folders',
                                    path: '/org/gnome/desktop/app-folders/',
                                });
                                const lbl = findInActor(actor, n => n instanceof St.Label)?.text || '';
                                for (const fid of rootFolders.get_strv('folder-children')) {
                                    const fSet = new Gio.Settings({
                                        schema_id: 'org.gnome.desktop.app-folders.folder',
                                        path: `/org/gnome/desktop/app-folders/folders/${fid}/`,
                                    });
                                    const rawName = fSet.get_string('name');
                                    const dispName = fSet.get_boolean('translate')
                                        ? (Shell.util_get_translated_folder_name?.(rawName) || rawName)
                                        : rawName;
                                    if (actor._id === fid || dispName === lbl || rawName === lbl) {
                                        appIds = fSet.get_strv('apps');
                                        break;
                                    }
                                }
                            } catch (_e) {}
                        }
                        if (appIds.length > 0) {
                            const rebuildFolderPreview3x3 = () => {
                                const liveGrid = findInActor(actor, n => n.layout_manager instanceof Clutter.GridLayout);
                                const apps = getFolderApps();
                                if (!liveGrid || apps.length === 0)
                                    return;
                                const subSize = 18;
                                liveGrid.set_size(65, 65);
                                liveGrid.x_align = Clutter.ActorAlign.CENTER;
                                liveGrid.y_align = Clutter.ActorAlign.CENTER;
                                liveGrid.destroy_all_children();
                                const layout = new Clutter.GridLayout({
                                    row_homogeneous: true,
                                    column_homogeneous: true,
                                    row_spacing: 3,
                                    column_spacing: 3,
                                });
                                liveGrid.layout_manager = layout;
                                const rtl = liveGrid.get_text_direction() === Clutter.TextDirection.RTL;
                                for (let i = 0; i < 9; i++) {
                                    const bin = new St.Bin({
                                        width: subSize,
                                        height: subSize,
                                    });
                                    if (i < apps.length)
                                        bin.set_child(apps[i].create_icon_texture(subSize));
                                    const col = rtl ? (2 - (i % 3)) : (i % 3);
                                    const row = Math.floor(i / 3);
                                    layout.attach(bin, col, row, 1, 1);
                                }
                            };
                            actor._gnomericksGrid3x3 = true;
                            rebuildFolderPreview3x3();
                            if (actor._folder && !actor._gnomericksFolderChangedHook) {
                                actor._gnomericksFolderChangedHook = actor._folder.connect('changed', () => {
                                    GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                                        rebuildFolderPreview3x3();
                                        return GLib.SOURCE_REMOVE;
                                    });
                                });
                            }
                            const iconBin = actor.icon?._iconBin || actor.icon?.get_first_child?.()?.get_first_child?.();
                            if (iconBin && !iconBin._gnomericksChildHook) {
                                iconBin._gnomericksChildHook = iconBin.connect('notify::child', () => {
                                    rebuildFolderPreview3x3();
                                });
                            }
                        }
                    }
                }
                const iconActor = isFolder ? null : findInActor(actor, n => n instanceof St.Icon);
                if (iconActor?.set_icon_size) {
                    iconActor.remove_all_transitions?.();
                    iconActor.set_icon_size(96);
                }
                const overviewIcon = actor.get_first_child?.();
                if (overviewIcon) {
                    overviewIcon.set_y_align?.(Clutter.ActorAlign.START);
                    overviewIcon.set_x_align?.(Clutter.ActorAlign.FILL);
                    overviewIcon.x_expand = true;
                }
                const box = overviewIcon?.get_first_child?.();
                if (box) {
                    box.set_y_align?.(Clutter.ActorAlign.START);
                    box.set_x_align?.(Clutter.ActorAlign.FILL);
                    box.x_expand = true;
                }
                const labelActor = findInActor(actor, n => n instanceof St.Label);
                if (labelActor) {
                    labelActor.set_x_align?.(Clutter.ActorAlign.FILL);
                    labelActor.x_expand = true;
                    if (labelActor.clutter_text) {
                        const ct = labelActor.clutter_text;
                        ct.single_line_mode = false;
                        ct.line_wrap = true;
                        ct.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
                        ct.ellipsize = Pango.EllipsizeMode.END;
                        this._patches.own(ct, 'set_line_wrap', () => {});
                        this._patches.own(ct, 'set_single_line_mode', () => {});
                        this._patches.define(ct, 'line_wrap', {
                            get: () => true,
                            set: () => {},
                            configurable: true,
                        });
                    }
                }

                this._patches.own(actor, '_updateMultiline', () => {});
                if (overviewIcon)
                    this._patches.own(overviewIcon, '_updateMultiline', () => {});

                if (inFolderDialog && !isFolder && typeof actor.getDragActor === 'function') {
                    this._patches.own(actor, 'getDragActorSource', () => actor.icon?.icon || actor.icon || actor);
                    const origItemDrag = actor.getDragActor.bind(actor);
                    this._patches.own(actor, 'getDragActor', (...args) => {
                        let dActor = null;
                        try {
                            if (actor.app?.create_icon_texture)
                                dActor = actor.app.create_icon_texture(96);
                        } catch (_e) {}
                        if (!dActor)
                            dActor = origItemDrag(...args);
                        if (dActor) {
                            const enforce96 = () => {
                                dActor.set_icon_size?.(96);
                                dActor.set_size?.(96, 96);
                                dActor.opacity = 255;
                                dActor.get_parent()?.set_child_above_sibling?.(dActor, null);
                            };
                            enforce96();
                            dActor.connect('style-changed', enforce96);
                            dActor.connect('parent-set', enforce96);
                            dActor.connect('notify::mapped', enforce96);
                        }
                        return dActor;
                    });
                }

                if (!actor._gnomericksHoverBound) {
                    actor._gnomericksHoverBound = true;
                    if (isFolder) {
                        const findVisibleDialog = (node) => {
                            if (!node)
                                return null;
                            if (node.has_style_class_name?.('app-folder-dialog') && node.visible)
                                return node;
                            let c = node.get_first_child?.();
                            while (c) {
                                const found = findVisibleDialog(c);
                                if (found)
                                    return found;
                                c = c.get_next_sibling?.();
                            }
                            return null;
                        };
                        const folderProto = actor.constructor?.prototype;
                        if (folderProto) {
                            const selfExt = this;
                            const origOpen = folderProto.open;
                            this._patches.patch(folderProto, 'open', function (...args) {
                                this._ensureFolderDialog?.();
                                const appDlg = this._dialog;
                                if (appDlg) {
                                    appDlg.background_color = null;
                                    if (appDlg.child)
                                        appDlg.child.y_align = Clutter.ActorAlign.START;
                                    if (appDlg._viewBox) {
                                        appDlg._viewBox.y_align = Clutter.ActorAlign.START;
                                        appDlg._viewBox.clip_to_allocation = true;
                                    }
                                    selfExt._styleOsxFolderDialog(appDlg, this);
                                }
                                return origOpen.apply(this, args);
                            });
                        }
                        actor.connect('clicked', () => {
                            GLib.timeout_add(GLib.PRIORITY_DEFAULT, 25, () => {
                                const appDlg = actor._dialog;
                                if (appDlg?.visible) {
                                    this._styleOsxFolderDialog(appDlg, actor);
                                    const ordered = appDlg._view?._orderedItems;
                                    if (Array.isArray(ordered)) {
                                        for (const item of ordered)
                                            walk(item, true);
                                    }
                                }
                                return GLib.SOURCE_REMOVE;
                            });
                        });
                    }
                }
                return;
            }
            let child = actor.get_first_child?.();
            while (child) {
                walk(child, inFolderDialog);
                child = child.get_next_sibling?.();
            }
        };
        walk(root);
    }

    _styleOsxFolderDialog(dialog, folderActor) {
        if (!dialog || dialog._gnomericksStyling)
            return;
        dialog._gnomericksStyling = true;
        try {
            const monitor = Main.layoutManager.primaryMonitor || Main.layoutManager.monitors;
            if (!monitor)
                return;

            const itemCount = dialog._view?._items?.size
                || dialog._view?._orderedItems?.length
                || 1;
            const cols = 8;
            const rows = Math.max(1, Math.min(2, Math.ceil(itemCount / cols)));
            const drawerH = 54 + rows * 172;

            const grid = dialog._view?._grid;
            if (grid?.layoutManager) {
                if (typeof grid.setGridModes === 'function')
                    grid.setGridModes([{ rows, columns: cols }]);
                grid.layoutManager.columns_per_page = cols;
                grid.layoutManager.rows_per_page = rows;
                grid.layoutManager.allow_incomplete_pages = true;
                grid.layoutManager.page_valign = Clutter.ActorAlign.START;
                grid.translation_y = -14;
                grid.clipToView = false;
                grid.clip_to_allocation = false;
                grid._iconSize = 96;
                grid.layoutManager._iconSize = 96;
                this._patches.own(grid, '_findBestIconSize', () => 96);
                this._patches.own(grid.layoutManager, '_findBestIconSize', () => 96);
                const ordered = dialog._view?._orderedItems;
                const perPage = cols * rows;
                if (Array.isArray(ordered) && typeof grid.moveItem === 'function') {
                    for (let i = 0; i < ordered.length; i++) {
                        try {
                            grid.moveItem(ordered[i], Math.floor(i / perPage), i % perPage);
                        } catch (_e) {}
                    }
                }
                if (grid && typeof grid.adaptToSize === 'function') {
                    const origAdapt = grid.adaptToSize.bind(grid);
                    this._patches.own(grid, 'adaptToSize', (w, h) => origAdapt(w, Math.max(h || 0, 420)));
                }
                const applyFolderItem96 = (it) => {
                    if (!it)
                        return;
                    const itemProto = it.constructor?.prototype;
                    if (itemProto && typeof itemProto.getDragActor === 'function') {
                        const origProtoDrag = itemProto.getDragActor;
                        this._patches.patch(itemProto, 'getDragActor', function (...args) {
                            let dActor = null;
                            try {
                                if (this.app?.create_icon_texture)
                                    dActor = this.app.create_icon_texture(96);
                            } catch (_e) {}
                            if (!dActor)
                                dActor = origProtoDrag.apply(this, args);
                            try {
                                if (dActor) {
                                    dActor.set_icon_size?.(96);
                                    dActor.set_size?.(96, 96);
                                    if (!dActor._gnomericksRaiseHook) {
                                        dActor._gnomericksRaiseHook = true;
                                        const raiseTop = () => dActor.get_parent()?.set_child_above_sibling?.(dActor, null);
                                        dActor.connect('notify::mapped', raiseTop);
                                        dActor.connect('parent-set', raiseTop);
                                    }
                                }
                            } catch (_e) {}
                            return dActor;
                        });
                    }
                    if (typeof it.getDragActor === 'function') {
                        const origGetDragActor = it.getDragActor.bind(it);
                        this._patches.own(it, 'getDragActor', (...args) => {
                            let dActor = null;
                            try {
                                if (it.app?.create_icon_texture)
                                    dActor = it.app.create_icon_texture(96);
                            } catch (_e) {}
                            if (!dActor)
                                dActor = origGetDragActor(...args);
                            try {
                                if (dActor) {
                                    dActor.set_icon_size?.(96);
                                    dActor.set_size?.(96, 96);
                                    if (!dActor._gnomericksRaiseHook) {
                                        dActor._gnomericksRaiseHook = true;
                                        const raiseTop = () => dActor.get_parent()?.set_child_above_sibling?.(dActor, null);
                                        dActor.connect('notify::mapped', raiseTop);
                                        dActor.connect('parent-set', raiseTop);
                                    }
                                }
                            } catch (_e) {}
                            return dActor;
                        });
                    }
                    const baseIcon = it.icon || it.get_first_child?.()?.get_first_child?.();
                    if (baseIcon) {
                        if (typeof baseIcon.setIconSize === 'function') {
                            try {
                                baseIcon.setIconSize(96);
                            } catch (_e) {}
                        }
                        if (baseIcon._iconBin)
                            baseIcon._iconBin.set_size?.(96, 96);
                    }
                    const set96 = (n) => {
                        if (!n)
                            return;
                        if (n instanceof St.Icon && n.set_icon_size) {
                            n.remove_all_transitions?.();
                            n.set_icon_size(96);
                        } else if (n instanceof St.Label && n.clutter_text) {
                            const ct = n.clutter_text;
                            ct.single_line_mode = false;
                            ct.line_wrap = true;
                            ct.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
                            ct.ellipsize = Pango.EllipsizeMode.END;
                            n.set_height?.(-1);
                        }
                        let ch = n.get_first_child?.();
                        while (ch) {
                            set96(ch);
                            ch = ch.get_next_sibling?.();
                        }
                    };
                    set96(it);
                };
                if (dialog._view?._items?.values) {
                    for (const it of dialog._view._items.values())
                        applyFolderItem96(it);
                }
                if (Array.isArray(ordered)) {
                    for (const it of ordered)
                        applyFolderItem96(it);
                }
                const gridContainer = grid?.layoutManager?._container || grid;
                if (dialog._view) {
                    if (dialog._view._scrollView)
                        dialog._view._scrollView.clip_to_allocation = false;
                    if (dialog._view._appGridLayout)
                        dialog._view._appGridLayout.showPageIndicators = () => {};
                    if (dialog._view._prevPageIndicator) {
                        dialog._view._prevPageIndicator.opacity = 0;
                        dialog._view._prevPageIndicator.hide();
                    }
                    if (dialog._view._nextPageIndicator) {
                        dialog._view._nextPageIndicator.opacity = 0;
                        dialog._view._nextPageIndicator.hide();
                    }
                }
                if (gridContainer && !gridContainer._gnomericksItem96Hook) {
                    gridContainer._gnomericksItem96Hook = gridContainer.connect('child-added', (_g, ch) => {
                        applyFolderItem96(ch);
                    });
                }
                grid.queue_relayout();
            }

            const dockTop = monitor.y + monitor.height - 96;

            let folderCenterX = Math.round(monitor.x + monitor.width / 2);
            let drawerTop = Math.round(monitor.y + (monitor.height - drawerH) / 2);
            let pointsUp = true;

            const srcFolder = folderActor || dialog._folder;
            if (srcFolder?.get_transformed_position) {
                const [fx, fy] = srcFolder.get_transformed_position();
                const [fw, fh] = srcFolder.get_transformed_size();
                if (fw > 0 && fh > 0) {
                    folderCenterX = Math.max(
                        monitor.x + 36,
                        Math.min(monitor.x + monitor.width - 36, Math.round(fx + fw / 2))
                    );
                    const belowTop = Math.round(fy + fh + 14);
                    if (belowTop + drawerH <= dockTop) {
                        pointsUp = true;
                        drawerTop = belowTop;
                    } else {
                        pointsUp = false;
                        drawerTop = Math.max(monitor.y + 42, Math.round(fy - drawerH - 14));
                    }
                }
            }

            const viewBox = dialog._viewBox || dialog;
            const clipBox = dialog.child || viewBox;
            const baseTop = drawerTop - monitor.y;

            clipBox.add_style_class_name('gnomericks-osx-drawer');
            clipBox.x_align = Clutter.ActorAlign.FILL;
            clipBox.y_align = Clutter.ActorAlign.START;
            clipBox.x_expand = true;
            clipBox.clip_to_allocation = true;
            clipBox.margin_top = 0;
            clipBox.width = monitor.width;
            clipBox._gnomericksLockedY = baseTop;
            clipBox._gnomericksPointsUp = pointsUp;
            clipBox._gnomericksTargetH = drawerH;

            viewBox.remove_style_class_name?.('gnomericks-osx-drawer');
            viewBox.x_align = Clutter.ActorAlign.FILL;
            viewBox.y_align = Clutter.ActorAlign.START;
            viewBox.x_expand = true;
            viewBox.margin_top = 0;
            viewBox.width = monitor.width;
            viewBox.height = drawerH;

            if (!dialog._isOpen) {
                clipBox.height = 0;
                clipBox.translation_y = pointsUp ? baseTop : (baseTop + drawerH);
                viewBox.translation_y = 0;
            } else if (!clipBox._gnomericksAnimating) {
                clipBox.height = drawerH;
                clipBox.translation_y = baseTop;
                viewBox.translation_y = 0;
            }

            if (!clipBox._gnomericksYLock) {
                clipBox._gnomericksYLock = clipBox.connect('notify::translation-y', () => {
                    if (!clipBox._gnomericksAnimating && dialog._isOpen && typeof clipBox._gnomericksLockedY === 'number' && clipBox.translation_y !== clipBox._gnomericksLockedY)
                        clipBox.translation_y = clipBox._gnomericksLockedY;
                });
            }

                this._patches.own(dialog, '_zoomAndFadeIn', function () {
                    const vb = this._viewBox || this;
                    const cb = this.child || vb;
                    const targetH = cb._gnomericksTargetH || drawerH;
                    const topY = cb._gnomericksLockedY ?? baseTop;
                    const up = cb._gnomericksPointsUp !== false;
                    this.remove_all_transitions?.();
                    this.background_color = null;
                    vb.remove_all_transitions?.();
                    vb.height = targetH;
                    vb.margin_top = 0;
                    vb.opacity = 255;
                    vb.translation_y = 0;

                    cb.remove_all_transitions?.();
                    cb._gnomericksAnimating = true;
                    cb.y_align = Clutter.ActorAlign.START;
                    cb.clip_to_allocation = true;
                    cb.margin_top = 0;
                    cb.set({
                        translation_x: 0,
                        translation_y: up ? topY : (topY + targetH),
                        scale_x: 1,
                        scale_y: 1,
                        opacity: 255,
                    });
                    cb.height = 0;
                    cb.ease?.({
                        height: targetH,
                        translation_y: topY,
                        duration: 420,
                        mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                        onComplete: () => {
                            cb._gnomericksAnimating = false;
                            cb.clip_to_allocation = false;
                            cb.translation_y = topY;
                            cb.height = targetH;
                        },
                    });

                    const singleNotch = Main.layoutManager?.uiGroup?._gnomericksSingleNotch;
                    if (singleNotch) {
                        singleNotch.remove_all_transitions?.();
                        singleNotch.opacity = 0;
                        singleNotch.visible = true;
                        singleNotch.ease?.({
                            opacity: 255,
                            delay: 15,
                            duration: 140,
                            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                        });
                    }
                    this._needsZoomAndFade = false;
                    if (this._sourceMappedId === 0 && this._source) {
                        this._sourceMappedId = this._source.connect(
                            'notify::mapped', this._zoomAndFadeOut.bind(this));
                    }
                });
                this._patches.own(dialog, '_zoomAndFadeOut', function () {
                    if (!this._isOpen)
                        return;
                    const vb = this._viewBox || this;
                    const cb = this.child || vb;
                    const targetH = cb._gnomericksTargetH || drawerH;
                    const topY = cb._gnomericksLockedY ?? baseTop;
                    const up = cb._gnomericksPointsUp !== false;
                    if (!this._source?.mapped) {
                        const sn = Main.layoutManager?.uiGroup?._gnomericksSingleNotch;
                        if (sn)
                            sn.visible = false;
                        this._gnomericksSetTilesOpacity?.(false);
                        this.hide();
                        return;
                    }
                    this._gnomericksSetTilesOpacity?.(false);
                    const singleNotch = Main.layoutManager?.uiGroup?._gnomericksSingleNotch;
                    if (singleNotch) {
                        singleNotch.remove_all_transitions?.();
                        singleNotch.opacity = 255;
                        singleNotch.ease?.({
                            opacity: 0,
                            delay: 285,
                            duration: 90,
                            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
                            onComplete: () => {
                                const sn = Main.layoutManager?.uiGroup?._gnomericksSingleNotch;
                                if (sn)
                                    sn.visible = false;
                            },
                        });
                    }
                    this.remove_all_transitions?.();
                    this.background_color = null;
                    vb.remove_all_transitions?.();
                    vb.height = targetH;

                    cb.remove_all_transitions?.();
                    cb._gnomericksAnimating = true;
                    cb.clip_to_allocation = true;
                    cb.ease?.({
                        height: 0,
                        translation_y: up ? topY : (topY + targetH),
                        duration: 400,
                        mode: Clutter.AnimationMode.EASE_IN_OUT_CUBIC,
                        onComplete: () => {
                            cb._gnomericksAnimating = false;
                            cb.height = 0;
                            cb.translation_y = up ? topY : (topY + targetH);
                            vb.translation_y = 0;
                            this.hide();
                            if (Array.isArray(this._popdownCallbacks)) {
                                this._popdownCallbacks.forEach(func => func());
                                this._popdownCallbacks = [];
                            }
                        },
                    });
                    this._needsZoomAndFade = false;
                });

            if (dialog._entryBox) {
                const ghostBtn = dialog._entryBox.get_first_child?.();
                const stackParent = ghostBtn?.get_next_sibling?.();
                const titleLabel = dialog._folderNameLabel || stackParent?.get_first_child?.();
                const nameEntry = dialog._entry || titleLabel?.get_next_sibling?.();
                const editBtn = dialog._editButton || stackParent?.get_next_sibling?.();

                if (ghostBtn && ghostBtn !== stackParent) {
                    ghostBtn.hide();
                    ghostBtn.set_size(0, 0);
                }
                if (editBtn) {
                    editBtn.hide();
                    editBtn.opacity = 0;
                    editBtn.set_size(0, 0);
                    if (!editBtn._gnomericksHideLock) {
                        editBtn._gnomericksHideLock = editBtn.connect('notify::visible', () => {
                            if (editBtn.visible)
                                editBtn.hide();
                        });
                    }
                }

                dialog._entryBox.x_align = Clutter.ActorAlign.START;
                dialog._entryBox.x_expand = false;
                dialog._entryBox.y_align = Clutter.ActorAlign.START;
                dialog._entryBox.y_expand = false;
                if (stackParent) {
                    stackParent.x_align = Clutter.ActorAlign.START;
                    stackParent.x_expand = false;
                }
                if (titleLabel) {
                    titleLabel.x_align = Clutter.ActorAlign.START;
                    titleLabel.x_expand = false;
                    titleLabel.set_style('padding: 4px 12px;');
                    titleLabel.show();
                }
                if (nameEntry) {
                    nameEntry.x_align = Clutter.ActorAlign.START;
                    nameEntry.x_expand = false;
                    nameEntry.width = 260;
                    nameEntry.show();
                }

                dialog._switchActor = (from, to) => {
                    if (from) {
                        from.remove_all_transitions?.();
                        from.opacity = 0;
                        from.reactive = false;
                    }
                    if (to) {
                        to.remove_all_transitions?.();
                        to.show();
                        to.opacity = 255;
                        to.reactive = true;
                    }
                };

                if (titleLabel && !titleLabel._gnomericksLabelClick) {
                    titleLabel._gnomericksLabelClick = true;
                    titleLabel.reactive = true;
                    titleLabel.track_hover = true;
                    const labelClick = new Clutter.ClickAction();
                    labelClick.connect('clicked', () => {
                        if (titleLabel.opacity > 0)
                            dialog._showFolderEntry?.();
                    });
                    titleLabel.add_action(labelClick);
                }

                if (dialog._viewBox && !dialog._viewBox._gnomericksOutsideClick) {
                    dialog._viewBox._gnomericksOutsideClick = true;
                    dialog._viewBox.reactive = true;
                    const drawerClick = new Clutter.ClickAction();
                    drawerClick.connect('clicked', () => {
                        if (nameEntry && nameEntry.opacity > 0) {
                            const [px, py] = drawerClick.get_coords();
                            const hit = global.stage.get_actor_at_pos(Clutter.PickMode.ALL, px, py);
                            if (!hit || (!nameEntry.contains(hit) && hit !== nameEntry))
                                dialog._showFolderLabel?.();
                        }
                    });
                    dialog._viewBox.add_action(drawerClick);
                }

                const syncTitleX = () => {
                    if (!dialog.visible || !dialog._entryBox)
                        return;
                    const firstItem = dialog._view?._orderedItems?.at?.(0);
                    const findFirstIcon = (node) => {
                        if (!node)
                            return null;
                        if (node instanceof St.Icon)
                            return node;
                        let ch = node.get_first_child?.();
                        while (ch) {
                            const found = findFirstIcon(ch);
                            if (found)
                                return found;
                            ch = ch.get_next_sibling?.();
                        }
                        return null;
                    };
                    const firstIcon = findFirstIcon(firstItem);
                    if (firstIcon?.get_transformed_position) {
                        const [ix] = firstIcon.get_transformed_position();
                        const relX = Math.max(38, Math.round(ix - monitor.x) - 12);
                        if (relX >= 38 && relX <= 450)
                            dialog._entryBox.set_style(`margin-left: ${relX}px; margin-top: 2px; border: none; background: transparent; box-shadow: none;`);
                    }
                };
                const visCols = Math.max(1, Math.min(cols, itemCount));
                const colSpan = (monitor.width - 112) / visCols;
                const initLeftX = Math.max(38, Math.round(56 + (colSpan - 84) / 2 - 12));
                dialog._entryBox.set_style(`margin-left: ${initLeftX}px; margin-top: 2px; border: none; background: transparent; box-shadow: none;`);
                syncTitleX();
                if (grid && !grid._gnomericksTitleSync) {
                    grid._gnomericksTitleSync = grid.connect('notify::allocation', syncTitleX);
                }
                GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                    syncTitleX();
                    return GLib.SOURCE_REMOVE;
                });
            }

            const uiGroup = Main.layoutManager?.uiGroup;
            if (uiGroup) {
                const clipW = 46;
                const clipH = pointsUp ? 23 : 24;
                const notchX = folderCenterX - Math.round(clipW / 2);
                const notchY = pointsUp
                    ? (drawerTop - clipH + 2)
                    : (drawerTop + drawerH - 3);
                let notch = uiGroup._gnomericksSingleNotch;
                if (!notch) {
                    notch = new St.Widget({
                        width: clipW,
                        height: clipH,
                        clip_to_allocation: true,
                    });
                    const diamond = new St.Widget({
                        width: 30,
                        height: 30,
                        clip_to_allocation: true,
                    });
                    diamond.set_pivot_point(0.5, 0.5);
                    diamond.rotation_angle_z = 45;

                    const linenFill = new St.Widget({
                        width: 54,
                        height: 54,
                        x: -12,
                        y: -12,
                        style_class: 'gnomericks-osx-notch-fill',
                    });
                    linenFill.set_pivot_point(0.5, 0.5);
                    linenFill.rotation_angle_z = -45;
                    diamond.add_child(linenFill);

                    const borderLine = new St.DrawingArea({
                        width: clipW,
                        height: clipH,
                    });
                    borderLine.connect('repaint', (area) => {
                        const cr = area.get_context();
                        const [w, h] = area.get_surface_size();
                        cr.setOperator(Cairo.Operator.CLEAR);
                        cr.paint();
                        cr.setOperator(Cairo.Operator.OVER);
                        cr.setLineWidth(2.0);
                        cr.setLineCap(Cairo.LineCap.ROUND);
                        cr.setLineJoin(Cairo.LineJoin.MITER);
                        cr.setSourceRGBA(1, 1, 1, 0.72);
                        if (area._pointsUp) {
                            cr.moveTo(1.5, h - 1.5);
                            cr.lineTo(w / 2, 1.5);
                            cr.lineTo(w - 1.5, h - 1.5);
                        } else {
                            cr.moveTo(1.5, 2.5);
                            cr.lineTo(w / 2, h - 1.5);
                            cr.lineTo(w - 1.5, 2.5);
                        }
                        cr.stroke();
                        cr.$dispose();
                    });

                    notch.add_child(diamond);
                    notch.add_child(borderLine);
                    notch._diamond = diamond;
                    notch._borderLine = borderLine;
                    uiGroup.add_child(notch);
                    uiGroup._gnomericksSingleNotch = notch;
                    dialog._gnomericksNotch = notch;
                }
                if (notch._diamond) {
                    notch._diamond.set_position(8, pointsUp ? 7 : -14);
                }
                if (notch._borderLine) {
                    notch._borderLine._pointsUp = pointsUp;
                    notch._borderLine.queue_repaint();
                }
                notch.set_size(clipW, clipH);
                notch._borderLine?.set_size(clipW, clipH);
                notch.set_position(notchX, notchY);
                const topSibling = uiGroup.get_last_child?.();
                if (topSibling && topSibling !== notch)
                    uiGroup.set_child_above_sibling?.(notch, topSibling);
                notch.visible = true;
            }

            const setTilesOpacity = (dimmed) => {
                const folderLbl = srcFolder?.icon?.label;
                if (folderLbl) {
                    folderLbl.remove_all_transitions?.();
                    if (folderLbl.ease) {
                        folderLbl.ease({
                            opacity: dimmed ? 0 : 255,
                            duration: dimmed ? 340 : 300,
                            mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
                        });
                    } else {
                        folderLbl.opacity = dimmed ? 0 : 255;
                    }
                }
                const appDisp = Main.overview?._overview?._controls?._appDisplay;
        if (appDisp?._pageIndicators) {
            appDisp._pageIndicators.x_align = Clutter.ActorAlign.CENTER;
            appDisp._pageIndicators.x_expand = true;
        }
                if (!appDisp)
                    return;
                appDisp.opacity = 255;
                const walkTiles = (node) => {
                    if (!node)
                        return;
                    if (node.has_style_class_name?.('overview-tile')) {
                        const targetOp = (!dimmed || node === srcFolder) ? 255 : 38;
                        node.remove_all_transitions?.();
                        if (node.ease) {
                            node.ease({
                                opacity: targetOp,
                                duration: 380,
                                mode: Clutter.AnimationMode.EASE_IN_OUT_QUAD,
                            });
                        } else {
                            node.opacity = targetOp;
                        }
                        return;
                    }
                    let c = node.get_first_child?.();
                    while (c) {
                        walkTiles(c);
                        c = c.get_next_sibling?.();
                    }
                };
                walkTiles(appDisp);
            };

            if (!dialog._gnomericksVisHooked) {
                dialog._gnomericksVisHooked = true;
                dialog.connect('notify::opacity', () => {
                    if (uiGroup._gnomericksSingleNotch)
                        uiGroup._gnomericksSingleNotch.opacity = dialog.opacity;
                });
                dialog.connect('notify::visible', () => {
                    if (!dialog.visible) {
                        if (uiGroup._gnomericksSingleNotch)
                            uiGroup._gnomericksSingleNotch.visible = false;
                        setTilesOpacity(false);
                    }
                });
            }

            dialog._gnomericksSetTilesOpacity = setTilesOpacity;
            setTilesOpacity(true);
        } finally {
            dialog._gnomericksStyling = false;
        }
    }

    _patchFolderPreviewGrid(folderActor) {
        const proto = folderActor ? Object.getPrototypeOf(folderActor) : null;
        if (!proto || typeof proto._createIcon !== 'function')
            return;
        this._patches.patch(proto, '_createIcon', function (iconSize) {
            const layout = new Clutter.GridLayout({
                row_homogeneous: true,
                column_homogeneous: true,
                row_spacing: 3,
                column_spacing: 3,
            });
            const icon = new St.Widget({
                layout_manager: layout,
                width: 65,
                height: 65,
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
                style_class: 'app-folder-icon',
            });
            const subSize = 18;
            let appIds = this._folder?.get_strv?.('apps') || [];
            const appSys = Shell.AppSystem.get_default();
            const apps = appIds.length > 0
                ? appIds.map(id => appSys.lookup_app(id)).filter(Boolean)
                : (this._apps || []);
            const rtl = icon.get_text_direction() === Clutter.TextDirection.RTL;
            for (let i = 0; i < 9; i++) {
                const bin = new St.Bin({ width: subSize, height: subSize });
                if (i < apps.length)
                    bin.set_child(apps[i].create_icon_texture(subSize));
                const col = rtl ? (2 - (i % 3)) : (i % 3);
                const row = Math.floor(i / 3);
                layout.attach(bin, col, row, 1, 1);
            }
            const wrapper = new St.Bin({
                style_class: 'app-folder-icon-box',
                x_align: Clutter.ActorAlign.CENTER,
                y_align: Clutter.ActorAlign.CENTER,
            });
            wrapper.set_child(icon);
            return wrapper;
        });
    }

    _syncAppGridWorkspaces() {
        const disableInAppGrid = this._settings?.get_boolean('disable-workspaces-in-app-grid') ?? false;
        const hidePanelInAppGrid = this._settings?.get_boolean('hide-panel-in-app-grid') ?? false;
        const val = this._stateAdj ? this._stateAdj.value : 0;
        let t = 0;
        if (Main.overview.visible && val > 1.8)
            this._bindAppGridHoverHighlight();
        if (Main.overview.visible && val > 1.0) {
            t = val <= 2.0
                ? Math.max(0, Math.min(1, val - 1.0))
                : Math.max(0, Math.min(1, 3.0 - val));
        }

        if (this._wsDisplay) {
            if (disableInAppGrid && t > 0) {
                this._wsDisplay.opacity = Math.round(255 * (1.0 - t));
            } else {
                this._wsDisplay.opacity = 255;
            }
        }

        const panelBox = Main.layoutManager?.panelBox;
        const panelH = panelBox?.height || 30;
        if (panelBox) {
            panelBox.opacity = 255;
            panelBox.visible = true;
            if (hidePanelInAppGrid && t > 0) {
                panelBox.translation_y = -Math.round(panelH * t);
                if (t >= 0.95)
                    panelBox.add_style_class_name('gnomericks-panel-no-shadow');
                else
                    this._updatePanelShadow?.();
            } else {
                panelBox.translation_y = 0;
                this._updatePanelShadow?.();
            }
        }

        const searchBin = Main.overview.searchEntry?.get_parent?.() || this._searchEntryBin;
        if (searchBin && searchBin.translation_y !== 0)
            searchBin.translation_y = 0;
    }

    _fixAppMenuEllipsize() {
        const label = Main.panel?.statusArea?.appMenu?._label;
        if (!label)
            return;
        const ct = label.clutter_text;
        const enforce = () => {
            if (ct.ellipsize !== Pango.EllipsizeMode.NONE)
                ct.ellipsize = Pango.EllipsizeMode.NONE;
            Main.panel.statusArea.appMenu?.queue_relayout();
        };
        enforce();
        this._appMenuLabelSigId = label.connect('notify::text', enforce);
        this._appMenuStyleSigId = label.connect('style-changed', enforce);
        this._appMenuEllipsizeSigId = ct.connect('notify::ellipsize', enforce);
    }

    _setupPanelShadowWatcher() {
        this._trackedWins = new Map();
        const trackWin = (win) => {
            if (!win || this._trackedWins.has(win))
                return;
            const ids = [
                win.connect('notify::maximized-horizontally', () => this._updatePanelShadow()),
                win.connect('notify::maximized-vertically', () => this._updatePanelShadow()),
                win.connect('notify::minimized', () => this._updatePanelShadow()),
                win.connect('unmanaged', () => {
                    this._untrackWin(win);
                    this._updatePanelShadow();
                }),
            ];
            this._trackedWins.set(win, ids);
        };

        this._winCreatedId = global.display.connect('window-created', (_d, win) => {
            trackWin(win);
            this._updatePanelShadow();
        });
        this._restackedId = global.display.connect('restacked', () => this._updatePanelShadow());
        this._wsChangedId = global.workspace_manager.connect('active-workspace-changed', () => {
            if (this._wsShadowTimerId) {
                GLib.source_remove(this._wsShadowTimerId);
                this._wsShadowTimerId = null;
            }
            this._wsShadowTimerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 320, () => {
                this._wsShadowTimerId = null;
                this._updatePanelShadow();
                return GLib.SOURCE_REMOVE;
            });
        });

        for (const actor of global.get_window_actors())
            trackWin(actor.meta_window);

        this._updatePanelShadow();
    }

    _untrackWin(win) {
        const ids = this._trackedWins?.get(win);
        if (!ids)
            return;
        for (const id of ids) {
            try { win.disconnect(id); } catch (_e) {}
        }
        this._trackedWins.delete(win);
    }

    _updatePanelShadow() {
        const panelBox = Main.layoutManager?.panelBox;
        if (!panelBox)
            return;
        const activeWs = global.workspace_manager.get_active_workspace();
        let hasMaximized = false;
        for (const win of activeWs.list_windows()) {
            if (!win.minimized && win.maximized_horizontally && win.maximized_vertically) {
                hasMaximized = true;
                break;
            }
        }
        const acrylicBg = Main.layoutManager?.uiGroup?.get_children?.().find(c => c.get_name?.() === 'gnomericks-acrylic-bg');
        if (hasMaximized) {
            panelBox.add_style_class_name('gnomericks-panel-no-shadow');
            acrylicBg?.add_style_class_name('gnomericks-panel-no-shadow');
        } else {
            panelBox.remove_style_class_name('gnomericks-panel-no-shadow');
            acrylicBg?.remove_style_class_name('gnomericks-panel-no-shadow');
        }

        if (this._dotFixTimerId) {
            GLib.source_remove(this._dotFixTimerId);
            this._dotFixTimerId = null;
        }
        this._dotFixTimerId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 550, () => {
            this._dotFixTimerId = null;
            const acts = Main.panel?.statusArea?.activities;
            if (acts) {
                const stack = new Array(acts);
                while (stack.length > 0) {
                    const n = stack.pop();
                    if (n?._dot && !n.destroying) {
                        n.set_scale(1.0, 1.0);
                        n._dot.set_scale(1.0, 1.0);
                    }
                    if (typeof n?.get_children === 'function') {
                        for (const c of n.get_children())
                            stack.push(c);
                    }
                }
            }
            return GLib.SOURCE_REMOVE;
        });

    }
    _relayoutPanelTree() {
        const stack = new Array(Main.panel);
        while (stack.length > 0) {
            const node = stack.pop();
            if (node?.has_style_class_name?.('workspace-dot') || node?.get_name?.() === 'panelActivities')
                continue;
            if (node?.clutter_text) {
                node.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
                if (typeof node.get_text === 'function' && typeof node.set_text === 'function') {
                    const txt = node.get_text();
                    if (txt) {
                        node.set_text('');
                        node.set_text(txt);
                    }
                }
            }
            node?.queue_relayout?.();
            if (typeof node?.get_children === 'function') {
                for (const child of node.get_children())
                    stack.push(child);
            }
        }
    }

    _attachTooltipPointer(label) {
        if (!label || label._gnomericksPointer)
            return;
        const arrow = new St.DrawingArea({
            width: 14,
            height: 7,
            reactive: false,
            visible: label.visible,
        });
        arrow.connect('repaint', (area) => {
            const cr = area.get_context();
            const themeNode = label.get_theme_node();
            const [gradType, gradStart, gradEnd] = themeNode.get_background_gradient();
            const fillCol = (gradType !== St.GradientType.NONE && gradEnd) ? gradEnd : themeNode.get_background_color();
            const borderCol = themeNode.get_border_color(St.Side.BOTTOM);

            cr.moveTo(0, 0);
            cr.lineTo(14, 0);
            cr.lineTo(7, 7);
            cr.closePath();
            cr.setSourceRGBA(fillCol.red / 255, fillCol.green / 255, fillCol.blue / 255, fillCol.alpha / 255);
            cr.fill();

            if (borderCol && borderCol.alpha > 0) {
                cr.setLineWidth(2.0);
                cr.moveTo(0.5, 0.2);
                cr.lineTo(7.0, 6.6);
                cr.lineTo(13.5, 0.2);
                cr.setSourceRGBA(borderCol.red / 255, borderCol.green / 255, borderCol.blue / 255, borderCol.alpha / 255);
                cr.stroke();
            }
            cr.$dispose();
        });
        const syncArrow = () => {
            if (!arrow || !label)
                return;
            arrow.visible = label.visible;
            arrow.opacity = label.opacity;
            if (label.visible) {
                const [lx, ly] = label.get_transformed_position();
                const [lw, lh] = label.get_transformed_size();
                arrow.set_position(Math.round(lx + lw / 2 - 7), Math.round(ly + lh - 1));
                arrow.queue_repaint();
            }
        };
        Main.uiGroup.add_child(arrow);
        const ids = [
            label.connect('notify::visible', syncArrow),
            label.connect('notify::opacity', syncArrow),
            label.connect('notify::allocation', syncArrow),
            label.connect('style-changed', () => arrow.queue_repaint()),
        ];
        label.connect('destroy', () => {
            if (arrow.get_parent())
                arrow.get_parent().remove_child(arrow);
            arrow.destroy();
        });
        label._gnomericksPointer = {arrow, ids};
        this._tooltipLabels.add(label);
        syncArrow();
    }

    _setupDockTooltipPointers() {
        this._tooltipLabels = new Set();
        for (const child of Main.uiGroup.get_children()) {
            if (child.has_style_class_name?.('dash-label'))
                this._attachTooltipPointer(child);
        }
        this._uiGroupAddedId = Main.uiGroup.connect('child-added', (_grp, actor) => {
            if (actor.has_style_class_name?.('dash-label'))
                this._attachTooltipPointer(actor);
        });
    }

    _restoreDockTooltipPointers() {
        if (this._uiGroupAddedId) {
            Main.uiGroup.disconnect(this._uiGroupAddedId);
            this._uiGroupAddedId = null;
        }
        if (this._tooltipLabels) {
            for (const label of this._tooltipLabels) {
                const ptr = label._gnomericksPointer;
                if (!ptr)
                    continue;
                for (const id of ptr.ids) {
                    try { label.disconnect(id); } catch (_e) {}
                }
                if (ptr.arrow?.get_parent())
                    ptr.arrow.get_parent().remove_child(ptr.arrow);
                try { ptr.arrow?.destroy(); } catch (_e) {}
                label._gnomericksPointer = null;
            }
            this._tooltipLabels.clear();
            this._tooltipLabels = null;
        }
    }

    _patchOsdWindow(win) {
        if (!win || win._gnomericksOsdPatched)
            return;
        win._gnomericksOsdPatched = true;
        if (win._hbox) {
            win._hbox.orientation = Clutter.Orientation.VERTICAL;
            win._hbox.set_x_align(Clutter.ActorAlign.CENTER);
        }
        if (win._icon) {
            win._icon.set_x_align(Clutter.ActorAlign.CENTER);
            win._icon.set_y_align(Clutter.ActorAlign.CENTER);
            win._icon.set_y_expand(true);
            win._icon.set_icon_size(84);
            win._icon.set_pivot_point(0.5, 0.5);
            win._icon.scale_x = 1.14;
        }
        if (win._vbox) {
            win._vbox.set_x_align(Clutter.ActorAlign.CENTER);
            win._vbox.set_x_expand(true);
        }
        if (win._label) {
            win._label.visible = false;
            win._gnomericksLabelVisId = win._label.connect('notify::visible', () => {
                if (win._label.visible)
                    win._label.visible = false;
            });
        }
    }

    _parseTimeSec(str, defH, defM) {
        const parts = (str || '').trim().split(':');
        if (parts.length !== 2)
            return defH * 3600 + defM * 60;
        const h = parseInt(parts.at(0), 10);
        const m = parseInt(parts.at(1), 10);
        if (Number.isNaN(h) || Number.isNaN(m))
            return defH * 3600 + defM * 60;
        return Math.min(23, Math.max(0, h)) * 3600 + Math.min(59, Math.max(0, m)) * 60;
    }

    _scheduleNextThemeAlarm(applyCurrentPeriod = false) {
        if (this._schedTimerId) {
            GLib.source_remove(this._schedTimerId);
            this._schedTimerId = null;
        }
        if (!this._settings?.get_boolean('auto-theme-schedule'))
            return;

        const lightStr = this._settings.get_string('auto-theme-light-time') || '07:00';
        const darkStr = this._settings.get_string('auto-theme-dark-time') || '20:00';
        const lightSec = this._parseTimeSec(lightStr, 7, 0);
        const darkSec = this._parseTimeSec(darkStr, 20, 0);
        if (lightSec === darkSec)
            return;

        const now = GLib.DateTime.new_now_local();
        const curSec = now.get_hour() * 3600 + now.get_minute() * 60 + now.get_second();

        if (applyCurrentPeriod) {
            const shouldBeDark = (lightSec < darkSec)
                ? (curSec >= darkSec || curSec < lightSec)
                : (curSec >= darkSec && curSec < lightSec);
            const target = shouldBeDark ? 'prefer-dark' : 'default';
            if (this._ifaceSettings?.get_string('color-scheme') !== target)
                this._ifaceSettings?.set_string('color-scheme', target);
        }

        const daySec = 86400;
        const toLight = (lightSec - curSec + daySec) % daySec || daySec;
        const toDark = (darkSec - curSec + daySec) % daySec || daySec;
        const nextIsDark = toDark <= toLight;
        const waitSec = Math.max(1, nextIsDark ? toDark : toLight);

        this._schedTimerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, waitSec, () => {
            this._schedTimerId = null;
            const target = nextIsDark ? 'prefer-dark' : 'default';
            this._ifaceSettings?.set_string('color-scheme', target);
            if (this._settings?.get_boolean('auto-theme-notify')) {
                try {
                    Main.notify('Gnomericks', nextIsDark ? `Scheduled Dark Mode (${darkStr})` : `Scheduled Light Mode (${lightStr})`);
                } catch (_e) {}
            }
            this._scheduleNextThemeAlarm(false);
            return GLib.SOURCE_REMOVE;
        });
    }

    _setupThemeScheduler() {
        this._schedSigIds = [
            this._settings.connect('changed::auto-theme-schedule', () => this._scheduleNextThemeAlarm(true)),
            this._settings.connect('changed::auto-theme-light-time', () => this._scheduleNextThemeAlarm(false)),
            this._settings.connect('changed::auto-theme-dark-time', () => this._scheduleNextThemeAlarm(false)),
        ];
        try {
            this._sleepSignalId = Gio.DBus.system.signal_subscribe(
                'org.freedesktop.login1',
                'org.freedesktop.login1.Manager',
                'PrepareForSleep',
                '/org/freedesktop/login1',
                null,
                Gio.DBusSignalFlags.NONE,
                (_conn, _sender, _path, _iface, _signal, params) => {
                    const goingToSleep = params.get_child_value(0).get_boolean();
                    if (!goingToSleep)
                        this._scheduleNextThemeAlarm(true);
                }
            );
        } catch (_e) {
            this._sleepSignalId = null;
        }
        const wallClock = Main.panel?.statusArea?.dateMenu?._clock;
        if (wallClock) {
            this._lastWallSec = Math.floor(Date.now() / 1000);
            this._lastMonoSec = Math.floor(GLib.get_monotonic_time() / 1000000);
            this._wallClockObj = wallClock;
            this._wallClockSigId = wallClock.connect('notify::clock', () => {
                const curWall = Math.floor(Date.now() / 1000);
                const curMono = Math.floor(GLib.get_monotonic_time() / 1000000);
                const drift = Math.abs((curWall - this._lastWallSec) - (curMono - this._lastMonoSec));
                this._lastWallSec = curWall;
                this._lastMonoSec = curMono;
                if (drift >= 15)
                    this._scheduleNextThemeAlarm(true);
            });
        }
        this._scheduleNextThemeAlarm(true);
    }

    _restoreThemeScheduler() {
        if (this._schedTimerId) {
            GLib.source_remove(this._schedTimerId);
            this._schedTimerId = null;
        }
        if (this._wallClockObj && this._wallClockSigId) {
            try { this._wallClockObj.disconnect(this._wallClockSigId); } catch (_e) {}
            this._wallClockObj = null;
            this._wallClockSigId = null;
        }
        if (this._sleepSignalId) {
            try { Gio.DBus.system.signal_unsubscribe(this._sleepSignalId); } catch (_e) {}
            this._sleepSignalId = null;
        }
        if (this._settings && this._schedSigIds) {
            for (const id of this._schedSigIds) {
                try { this._settings.disconnect(id); } catch (_e) {}
            }
            this._schedSigIds = null;
        }
    }

    _setupMavericksOsd() {
        const mgr = Main.osdWindowManager;
        if (!mgr)
            return;
        for (const win of (mgr._osdWindows || []))
            this._patchOsdWindow(win);
        this._osdMonSigId = Main.layoutManager.connect('monitors-changed', () => {
            GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
                for (const win of (Main.osdWindowManager?._osdWindows || []))
                    this._patchOsdWindow(win);
                return GLib.SOURCE_REMOVE;
            });
        });
    }

    _restoreOsd() {
        if (this._osdMonSigId) {
            Main.layoutManager.disconnect(this._osdMonSigId);
            this._osdMonSigId = null;
        }
        for (const win of (Main.osdWindowManager?._osdWindows || [])) {
            if (!win?._gnomericksOsdPatched)
                continue;
            win._gnomericksOsdPatched = false;
            if (win._hbox)
                win._hbox.orientation = Clutter.Orientation.HORIZONTAL;
            if (win._icon)
                win._icon.scale_x = 1.0;
                win._icon.set_icon_size(-1);
            if (win._label && win._gnomericksLabelVisId) {
                try { win._label.disconnect(win._gnomericksLabelVisId); } catch (_e) {}
                win._gnomericksLabelVisId = null;
            }
        }
    }

    _setDateMenuExtrasVisible(visible) {
        const dm = Main.panel?.statusArea?.dateMenu;
        if (!dm)
            return;
        if (this._dateMenuVisIds) {
            for (const [obj, id] of this._dateMenuVisIds) {
                try { obj.disconnect(id); } catch (_e) {}
            }
            this._dateMenuVisIds = null;
        }
        const items = [dm._eventsItem, dm._clocksItem, dm._weatherItem].filter(Boolean);
        if (!visible) {
            this._dateMenuVisIds = [];
            for (const item of items) {
                item.visible = false;
                const id = item.connect('notify::visible', () => {
                    if (item.visible)
                        item.visible = false;
                });
                this._dateMenuVisIds.push([item, id]);
            }
        } else {
            for (const item of items)
                item.visible = true;
        }
    }

    _syncPanelSize() {
        const mode = this._settings?.get_string('panel-size') || 'default';
        Main.panel?.statusArea?.keyboard?.add_style_class_name?.('gnomericks-kbd-indicator');
        for (const cls of PANEL_CLASSES) {
            Main.panel.remove_style_class_name(cls);
            Main.layoutManager?.panelBox?.remove_style_class_name?.(cls);
        }

        if (mode === 'compact') {
            Main.panel.add_style_class_name('mavericks-panel-compact');
            Main.layoutManager?.panelBox?.add_style_class_name?.('mavericks-panel-compact');
        }

        Main.layoutManager?.panelBox?.queue_relayout?.();
        this._relayoutPanelTree();
        if (this._panelRelayoutId) {
            GLib.source_remove(this._panelRelayoutId);
            this._panelRelayoutId = null;
        }
        this._panelRelayoutId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._panelRelayoutId = null;
            Main.layoutManager?.panelBox?.queue_relayout?.();
        this._relayoutPanelTree();
            return GLib.SOURCE_REMOVE;
        });
    }

    _resolveDarkMode() {
        const mode = this._settings?.get_string('shelf-theme') || 'auto';
        if (mode === 'dark')
            return true;
        if (mode === 'light')
            return false;
        const colorScheme = this._ifaceSettings?.get_string('color-scheme') || 'default';
        return colorScheme === 'prefer-dark';
    }

    _syncTheme() {
        const isDark = this._resolveDarkMode();
        for (const state of this._attachedDocks.values()) {
            state.renderer?.setDarkMode?.(isDark);
            state.behavior?.setDarkMode?.(isDark);
        }
    }

    _isDockContainer(actor) {
        return actor?.get_name?.() === 'dashtodockContainer' ||
               actor?.has_style_class_name?.('dashtodock');
    }

    _findBackground(root) {
        const stack = new Array(root);
        while (stack.length > 0) {
            const node = stack.pop();
            if (node.has_style_class_name?.('dash-background'))
                return node;
            for (const child of node.get_children())
                stack.push(child);
        }
        return null;
    }

    _syncDockEnabled() {
        const enabled = this._settings?.get_boolean('enable-dock-theme') ?? true;
        if (enabled) {
            this._setupDockTooltipPointers();
            for (const child of Main.uiGroup.get_children()) {
                if (this._isDockContainer(child))
                    this._attachToDock(child);
            }
        } else {
            this._restoreDockTooltipPointers();
            if (this._attachedDocks) {
                for (const [container, state] of this._attachedDocks.entries()) {
                    try {
                        state.behavior?.destroy();
                        state.renderer?.destroy();
                        if (state.destroyId)
                            container.disconnect(state.destroyId);
                        container.remove_style_class_name(DOCK_CLASS);
                    } catch (_e) {}
                }
                this._attachedDocks.clear();
            }
        }
    }

    _attachToDock(container) {
        if (!(this._settings?.get_boolean('enable-dock-theme') ?? true))
            return;
        if (this._attachedDocks.has(container))
            return;

        container.add_style_class_name(DOCK_CLASS);

        const isDark = this._resolveDarkMode();
        const bg = this._findBackground(container);
        const renderer = bg ? new this._ShelfRenderer(bg, isDark) : null;
        const behavior = new this._DockBehavior(container, this._SeparatorRenderer, this._settings);
        behavior.setDarkMode(isDark);

        const destroyId = container.connect('destroy', () => {
            this._attachedDocks.delete(container);
        });

        this._attachedDocks.set(container, {renderer, behavior, destroyId});
    }
}
