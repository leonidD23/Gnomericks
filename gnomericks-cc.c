#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdint.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <locale.h>

typedef void* ptr;
typedef unsigned long gulong;

static ptr (*fn_dgettext)(const char*, const char*);
static void (*fn_g_signal_emit_by_name)(ptr, const char*, ...);
static gulong (*fn_g_signal_connect_data)(ptr, const char*, ptr, ptr, ptr, int);
static void (*fn_g_object_set_data)(ptr, const char*, ptr);
static ptr (*fn_g_object_get_data)(ptr, const char*);
static const char* (*fn_g_type_name_from_instance)(ptr);

static ptr (*fn_gtk_widget_get_first_child)(ptr);
static ptr (*fn_gtk_widget_get_next_sibling)(ptr);
static ptr (*fn_gtk_widget_get_parent)(ptr);
static ptr (*fn_gtk_widget_get_display)(ptr);
static void (*fn_gtk_widget_set_visible)(ptr, int);
static void (*fn_gtk_widget_set_sensitive)(ptr, int);
static void (*fn_gtk_widget_add_css_class)(ptr, const char*);
static void (*fn_gtk_widget_remove_css_class)(ptr, const char*);
static void (*fn_gtk_widget_set_size_request)(ptr, int, int);
static void (*fn_gtk_widget_set_halign)(ptr, int);
static void (*fn_gtk_widget_set_valign)(ptr, int);
static void (*fn_gtk_widget_set_hexpand)(ptr, int);
static void (*fn_gtk_widget_set_vexpand)(ptr, int);
static void (*fn_gtk_widget_set_margin_start)(ptr, int);
static void (*fn_gtk_widget_set_margin_end)(ptr, int);
static void (*fn_gtk_widget_set_margin_top)(ptr, int);
static void (*fn_gtk_widget_set_margin_bottom)(ptr, int);

static ptr (*fn_gtk_box_new)(int orientation, int spacing);
static void (*fn_gtk_box_append)(ptr box, ptr child);
static ptr (*fn_gtk_button_new)(void);
static ptr (*fn_gtk_button_new_with_label)(const char* label);
static ptr (*fn_gtk_button_new_from_icon_name)(const char* icon_name);
static void (*fn_gtk_button_set_child)(ptr btn, ptr child);
static ptr (*fn_gtk_image_new_from_icon_name)(const char* icon_name);
static void (*fn_gtk_image_set_pixel_size)(ptr img, int size);
static ptr (*fn_gtk_label_new)(const char* str);
static void (*fn_gtk_label_set_justify)(ptr lbl, int jtype);
static ptr (*fn_gtk_search_entry_new)(void);
static void (*fn_gtk_search_entry_set_placeholder_text)(ptr entry, const char* text);
static const char* (*fn_gtk_editable_get_text)(ptr editable);
static void (*fn_gtk_window_set_default_size)(ptr win, int w, int h);
static void (*fn_gtk_window_set_title)(ptr win, const char* title);
static ptr (*fn_gtk_icon_theme_get_for_display)(ptr display);
static int (*fn_gtk_icon_theme_has_icon)(ptr theme, const char* icon_name);
static ptr (*fn_gtk_css_provider_new)(void);
static void (*fn_gtk_css_provider_load_from_string)(ptr prov, const char* css);
static void (*fn_gtk_style_context_add_provider_for_display)(ptr display, ptr prov, unsigned int prio);

static void (*fn_adw_toolbar_view_set_content)(ptr tv, ptr content);
static void (*fn_adw_header_bar_pack_start)(ptr hb, ptr child);
static void (*fn_adw_header_bar_pack_end)(ptr hb, ptr child);
static void (*fn_adw_header_bar_set_title_widget)(ptr hb, ptr w);
static ptr (*fn_adw_window_title_new)(const char* title, const char* subtitle);

static void (*real_set_sidebar)(ptr split_view, ptr sidebar);
static void (*real_set_content)(ptr split_view, ptr content);
static void (*real_set_collapsed)(ptr split_view, int collapsed);
static void (*real_set_show_content)(ptr split_view, int show_content);

static ptr g_split_view = NULL;
static ptr g_panel_list = NULL;
static bool g_is_ru = false;
static bool g_user_clicked = false;

typedef struct {
    const char* id;
    const char* en_label;
    const char* ru_label;
    const char* gettext_id;
    const char* icon0;
    const char* icon1;
    const char* icon2;
    const char* keywords;
} PanelDef;

static const PanelDef BANDS_FLAT[] = {
    {"background", "Appearance", NULL, "Appearance", "preferences-desktop-wallpaper", "preferences-desktop-theme", NULL, "appearance background wallpaper dark light style внешний вид фон тема"},
    {"multitasking", "Multitasking", NULL, "Multitasking", "preferences-system-windows", "window-new", NULL, "multitasking workspaces hot corners overview многозадачность рабочие столы"},
    {"privacy", "Privacy &\nSecurity", "Конфиденциальность\nи безопасность", NULL, "preferences-system-privacy", "system-lock-screen", NULL, "privacy security lock screen location camera конфиденциальность безопасность"},
    {"search", "Search", NULL, "Search", "preferences-system-search", "system-search", "edit-find", "search indexing files поиск"},
    {"notifications", "Notifications", NULL, "Notifications", "preferences-desktop-notification", "preferences-system-notifications", NULL, "notifications alerts banners dnd уведомления"},
    {"applications", "Apps", NULL, "Apps", "system-software-install", "preferences-desktop-apps", NULL, "apps applications permissions default приложения"},
    {"display", "Displays", NULL, "Displays", "display", "preferences-desktop-display", "video-display", "display monitor resolution scale refresh rate night light дисплеи монитор масштаб"},
    {"color", "Color", "Цвет", "Color", "preferences-color", "applications-graphics", NULL, "color profile calibration icc цвет профиль"},
    {"power", "Power", NULL, "Power", "gnome-power-manager", "battery-full-charged", NULL, "power battery energy suspend screen blank питание батарея"},
    {"keyboard", "Keyboard", NULL, "Keyboard", "input-keyboard", "preferences-desktop-keyboard", NULL, "keyboard shortcuts input sources typing клавиатура раскладка"},
    {"mouse", "Mouse &\nTouchpad", "Мышь и\nсенсорная панель", NULL, "input-mouse", "preferences-desktop-peripherals", NULL, "mouse touchpad trackpad scroll speed мышь тачпад"},
    {"sound", "Sound", NULL, "Sound", "preferences-desktop-sound", "multimedia-volume-control", "audio-card", "sound audio volume output input microphone звук громкость"},
    {"online-accounts", "Online\nAccounts", "Сетевые\nучётные записи", NULL, "network-workgroup", "goa-panel", "internet-mail", "online accounts google nextcloud mail calendar учетные записи"},
    {"network", "Network", NULL, "Network", "preferences-system-network", "network-wired", NULL, "network ethernet vpn proxy сеть"},
    {"wifi", "Wi-Fi", NULL, "Wi-Fi", "wifi", "network-wireless", "preferences-system-network", "wifi wireless wlan internet вайфай"},
    {"bluetooth", "Bluetooth", NULL, "Bluetooth", "bluetooth", "preferences-bluetooth", NULL, "bluetooth wireless devices headphones блютуз"},
    {"wwan", "Mobile\nNetwork", "Мобильная\nсеть", NULL, "pda", "network-cellular", "phone", "wwan mobile cellular modem sim мобильная сеть"},
    {"sharing", "Sharing", NULL, "Sharing", "preferences-system-sharing", "folder-remote", NULL, "sharing media file device name общий доступ"},
    {"printers", "Printers", NULL, "Printers", "printer", "scanner", NULL, "printers print queue принтеры"},
    {"wacom", "Wacom\nTablet", "Планшет\nWacom", NULL, "input-tablet", "preferences-desktop-peripherals", NULL, "wacom tablet stylus pen планшет"},
    {"wellbeing", "Screen Time", "Экранное время", NULL, "preferences-system-time", "appointment-soon", NULL, "wellbeing screen time limits breaks экранное время"},
    {"system", "System", NULL, "System", "hwinfo", "preferences-system", "dialog-information", "system region language date time users remote desktop ssh about система язык дата время пользователи"},
    {"universal-access", "Accessibility", "Специальные\nвозможности", NULL, "preferences-desktop-accessibility", NULL, NULL, "accessibility zoom contrast cursor hearing специальные возможности"},
    {NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL}
};

typedef struct {
    ptr btn;
    const PanelDef* def;
} GridItem;

static GridItem* g_items = NULL;
static int g_item_count = 0;

static void init_syms(void) {
    if (fn_g_type_name_from_instance) return;
    const char* loc = setlocale(LC_MESSAGES, NULL);
    if (loc && strncmp(loc, "ru", 2) == 0) g_is_ru = true;
    ptr (*fn_settings)(void) = dlsym(RTLD_DEFAULT, "gtk_settings_get_default");
    void (*fn_gset)(ptr, const char*, ...) = dlsym(RTLD_DEFAULT, "g_object_set");
    ptr st = fn_settings ? fn_settings() : NULL;
    if (st && fn_gset) fn_gset(st, "gtk-enable-animations", 0, NULL);

    #define LOAD(s) fn_##s = dlsym(RTLD_DEFAULT, #s)
    LOAD(dgettext);
    LOAD(g_signal_emit_by_name);
    LOAD(g_signal_connect_data);
    LOAD(g_object_set_data);
    LOAD(g_object_get_data);
    LOAD(g_type_name_from_instance);
    LOAD(gtk_widget_get_first_child);
    LOAD(gtk_widget_get_next_sibling);
    LOAD(gtk_widget_get_parent);
    LOAD(gtk_widget_get_display);
    LOAD(gtk_widget_set_visible);
    LOAD(gtk_widget_set_sensitive);
    LOAD(gtk_widget_add_css_class);
    LOAD(gtk_widget_remove_css_class);
    LOAD(gtk_widget_set_size_request);
    LOAD(gtk_widget_set_halign);
    LOAD(gtk_widget_set_valign);
    LOAD(gtk_widget_set_hexpand);
    LOAD(gtk_widget_set_vexpand);
    LOAD(gtk_widget_set_margin_start);
    LOAD(gtk_widget_set_margin_end);
    LOAD(gtk_widget_set_margin_top);
    LOAD(gtk_widget_set_margin_bottom);
    LOAD(gtk_box_new);
    LOAD(gtk_box_append);
    LOAD(gtk_button_new);
    LOAD(gtk_button_new_with_label);
    LOAD(gtk_button_new_from_icon_name);
    LOAD(gtk_button_set_child);
    LOAD(gtk_image_new_from_icon_name);
    LOAD(gtk_image_set_pixel_size);
    LOAD(gtk_label_new);
    LOAD(gtk_label_set_justify);
    LOAD(gtk_search_entry_new);
    LOAD(gtk_search_entry_set_placeholder_text);
    LOAD(gtk_editable_get_text);
    LOAD(gtk_window_set_default_size);
    LOAD(gtk_window_set_title);
    LOAD(gtk_icon_theme_get_for_display);
    LOAD(gtk_icon_theme_has_icon);
    LOAD(gtk_css_provider_new);
    LOAD(gtk_css_provider_load_from_string);
    LOAD(gtk_style_context_add_provider_for_display);
    LOAD(adw_toolbar_view_set_content);
    LOAD(adw_header_bar_pack_start);
    LOAD(adw_header_bar_pack_end);
    LOAD(adw_header_bar_set_title_widget);
    LOAD(adw_window_title_new);
    #undef LOAD
}

static ptr find_by_type(ptr root, const char* type_name) {
    if (!root || !fn_g_type_name_from_instance) return NULL;
    const char* tn = fn_g_type_name_from_instance(root);
    if (tn && strcmp(tn, type_name) == 0) return root;
    ptr c = fn_gtk_widget_get_first_child(root);
    while (c) {
        ptr found = find_by_type(c, type_name);
        if (found) return found;
        c = fn_gtk_widget_get_next_sibling(c);
    }
    return NULL;
}

static const char* get_panel_label(const PanelDef* d) {
    if (g_is_ru && d->ru_label) return d->ru_label;
    if (d->gettext_id && fn_dgettext) {
        const char* tr = (const char*)fn_dgettext("gnome-control-center-2.0", d->gettext_id);
        if (tr && *tr) return tr;
    }
    return d->en_label;
}

typedef struct {
    char panel_id[48];
    char sub_tag[64];
    char sub_title[128];
} HistEntry;

static HistEntry g_hist[64];
static int g_hist_len = 1;
static int g_hist_idx = 0;
static bool g_navigating_history = false;
static ptr g_nav_btns[32][2];
static int g_nav_btn_count = 0;

static bool is_showing_panel(void) {
    int (*fn_get_sc)(ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_split_view_get_show_content");
    return (g_split_view && fn_get_sc) ? (fn_get_sc(g_split_view) != 0) : false;
}

static ptr get_live_nav_view(void) {
    if (!g_split_view) return NULL;
    ptr (*fn_get_content)(ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_split_view_get_content");
    ptr content = fn_get_content ? fn_get_content(g_split_view) : g_split_view;
    return find_by_type(content, "AdwNavigationView");
}

static bool live_nav_has_prev(ptr nv) {
    if (!nv) return false;
    ptr (*fn_get_vis)(ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_view_get_visible_page");
    ptr (*fn_prev)(ptr, ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_view_get_previous_page");
    ptr vis = fn_get_vis ? fn_get_vis(nv) : NULL;
    return (vis && fn_prev && fn_prev(nv, vis) != NULL);
}

static int sync_nav_idle_cb(ptr data) {
    (void)data;
    ptr nv = is_showing_panel() ? get_live_nav_view() : NULL;
    bool can_back = (g_hist_idx > 0) || live_nav_has_prev(nv);
    bool can_fwd = (g_hist_idx < g_hist_len - 1);
    for (int i = 0; i < g_nav_btn_count; i++) {
        if (g_nav_btns[i][0] && fn_gtk_widget_set_sensitive)
            fn_gtk_widget_set_sensitive(g_nav_btns[i][0], can_back ? 1 : 0);
        if (g_nav_btns[i][1] && fn_gtk_widget_set_sensitive)
            fn_gtk_widget_set_sensitive(g_nav_btns[i][1], can_fwd ? 1 : 0);
    }
    return 0;
}

static void sync_nav_buttons(void) {
    sync_nav_idle_cb(NULL);
    unsigned int (*fn_idle)(ptr, ptr) = dlsym(RTLD_DEFAULT, "g_idle_add");
    if (fn_idle) fn_idle((ptr)sync_nav_idle_cb, NULL);
}

typedef struct {
    ptr widget;
    int step;
    int total;
} FadeCtx;

static int fade_step_cb(ptr data) {
    FadeCtx* ctx = (FadeCtx*)data;
    void (*fn_set_op)(ptr, double) = dlsym(RTLD_DEFAULT, "gtk_widget_set_opacity");
    int (*fn_is_m)(ptr) = dlsym(RTLD_DEFAULT, "gtk_widget_get_mapped");
    if (!ctx || !ctx->widget || !fn_set_op || (fn_is_m && !fn_is_m(ctx->widget))) {
        free(ctx);
        return 0;
    }
    ctx->step++;
    double t = (double)ctx->step / (double)ctx->total;
    if (t >= 1.0) {
        fn_set_op(ctx->widget, 1.0);
        free(ctx);
        return 0;
    }
    double smooth = t * t * (3.0 - 2.0 * t);
    fn_set_op(ctx->widget, smooth);
    return 1;
}

static void start_crossfade(ptr page_or_container) {
    if (!page_or_container) return;
    void (*fn_set_op)(ptr, double) = dlsym(RTLD_DEFAULT, "gtk_widget_set_opacity");
    unsigned int (*fn_to)(unsigned int, ptr, ptr) = dlsym(RTLD_DEFAULT, "g_timeout_add");
    ptr (*fn_tv_content)(ptr) = dlsym(RTLD_DEFAULT, "adw_toolbar_view_get_content");
    if (!fn_set_op || !fn_to) return;
    ptr tv = find_by_type(page_or_container, "AdwToolbarView");
    ptr body = (tv && fn_tv_content) ? fn_tv_content(tv) : NULL;
    if (!body) body = find_by_type(page_or_container, "GtkScrolledWindow");
    if (!body) return;
    fn_set_op(body, 0.0);
    FadeCtx* ctx = (FadeCtx*)calloc(1, sizeof(FadeCtx));
    ctx->widget = body;
    ctx->step = 0;
    ctx->total = 25;
    fn_to(16, (ptr)fade_step_cb, ctx);
}

static void begin_overlay_crossfade(void) {}

static void switch_without_slide(ptr split_view, int show_content) {
    if (!split_view || !real_set_show_content) return;
    ptr (*fn_settings)(void) = dlsym(RTLD_DEFAULT, "gtk_settings_get_default");
    void (*fn_gset)(ptr, const char*, ...) = dlsym(RTLD_DEFAULT, "g_object_set");
    ptr st = fn_settings ? fn_settings() : NULL;
    if (st && fn_gset) fn_gset(st, "gtk-enable-animations", 0, NULL);
    real_set_show_content(split_view, show_content);
    ptr (*fn_get_sb)(ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_split_view_get_sidebar");
    ptr (*fn_get_ct)(ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_split_view_get_content");
    ptr target_w = show_content ? (fn_get_ct ? fn_get_ct(split_view) : NULL) : (fn_get_sb ? fn_get_sb(split_view) : NULL);
    start_crossfade(target_w ? target_w : split_view);
}

static void push_hist_entry(const char* panel_id, const char* sub_tag, const char* sub_title) {
    const char* pid = panel_id ? panel_id : "";
    const char* tag = sub_tag ? sub_tag : "";
    const char* ttl = sub_title ? sub_title : "";
    if (g_hist_idx >= 0 && g_hist_idx < g_hist_len) {
        if (strcmp(g_hist[g_hist_idx].panel_id, pid) == 0 &&
            strcmp(g_hist[g_hist_idx].sub_tag, tag) == 0 &&
            strcmp(g_hist[g_hist_idx].sub_title, ttl) == 0) {
            sync_nav_buttons();
            return;
        }
    }
    if (g_hist_idx + 1 < 64) {
        g_hist_idx++;
        memset(&g_hist[g_hist_idx], 0, sizeof(HistEntry));
        strncpy(g_hist[g_hist_idx].panel_id, pid, sizeof(g_hist[g_hist_idx].panel_id) - 1);
        strncpy(g_hist[g_hist_idx].sub_tag, tag, sizeof(g_hist[g_hist_idx].sub_tag) - 1);
        strncpy(g_hist[g_hist_idx].sub_title, ttl, sizeof(g_hist[g_hist_idx].sub_title) - 1);
        g_hist_len = g_hist_idx + 1;
    }
    sync_nav_buttons();
}

static void strip_underline(const char* src_s, char* dst, size_t dst_sz) {
    size_t j = 0;
    for (size_t i = 0; src_s && src_s[i] && j + 1 < dst_sz; i++) {
        if (src_s[i] != '_') dst[j++] = src_s[i];
    }
    dst[j] = '\0';
}

static bool activate_row_by_title(ptr root, const char* target_title) {
    if (!root || !target_title || !*target_title || !fn_g_type_name_from_instance) return false;
    const char* tn = fn_g_type_name_from_instance(root);
    if (tn && (strcmp(tn, "AdwActionRow") == 0 || strcmp(tn, "CcListRow") == 0 || strcmp(tn, "AdwExpanderRow") == 0)) {
        const char* (*fn_row_title)(ptr) = dlsym(RTLD_DEFAULT, "adw_preferences_row_get_title");
        const char* raw = fn_row_title ? fn_row_title(root) : NULL;
        if (raw) {
            char clean[128];
            strip_underline(raw, clean, sizeof(clean));
            if (strcmp(clean, target_title) == 0 || strcasecmp(clean, target_title) == 0) {
                fn_g_signal_emit_by_name(root, "activated");
                return true;
            }
        }
    }
    ptr c = fn_gtk_widget_get_first_child(root);
    while (c) {
        if (activate_row_by_title(c, target_title)) return true;
        c = fn_gtk_widget_get_next_sibling(c);
    }
    return false;
}

typedef struct {
    char tag[64];
    char title[128];
} DeferredSubCtx;

static int open_subpage_deferred_cb(ptr data) {
    DeferredSubCtx* ctx = (DeferredSubCtx*)data;
    ptr nv = get_live_nav_view();
    if (nv && ctx) {
        g_navigating_history = true;
        if (ctx->tag[0] != '\0') {
            void (*fn_push_tag)(ptr, const char*) = dlsym(RTLD_DEFAULT, "adw_navigation_view_push_by_tag");
            if (fn_push_tag) fn_push_tag(nv, ctx->tag);
        } else if (ctx->title[0] != '\0') {
            ptr (*fn_get_vis)(ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_view_get_visible_page");
            ptr vis = fn_get_vis ? fn_get_vis(nv) : NULL;
            activate_row_by_title(vis ? vis : nv, ctx->title);
        }
        start_crossfade(nv);
        g_navigating_history = false;
    }
    free(ctx);
    sync_nav_buttons();
    return 0;
}

static void navigate_to_history_idx(int idx) {
    if (idx < 0 || idx >= g_hist_len) return;
    g_hist_idx = idx;
    HistEntry target = g_hist[g_hist_idx];
    g_navigating_history = true;

    if (target.panel_id[0] == '\0') {
        if (g_split_view) switch_without_slide(g_split_view, 0);
        g_navigating_history = false;
        sync_nav_buttons();
        return;
    }

    g_user_clicked = true;
    const char* (*fn_cur_panel)(ptr) = dlsym(RTLD_DEFAULT, "cc_panel_list_get_current_panel");
    void (*fn_set_active)(ptr, const char*) = dlsym(RTLD_DEFAULT, "cc_panel_list_set_active_panel");
    const char* cur = (g_panel_list && fn_cur_panel) ? fn_cur_panel(g_panel_list) : NULL;
    bool same_panel = (cur && strcmp(cur, target.panel_id) == 0 && is_showing_panel());

    if (!same_panel && g_panel_list && fn_set_active) fn_set_active(g_panel_list, target.panel_id);
    if (g_split_view && !is_showing_panel()) switch_without_slide(g_split_view, 1);

    ptr nv = get_live_nav_view();
    if (target.sub_tag[0] == '\0' && target.sub_title[0] == '\0') {
        if (nv && live_nav_has_prev(nv)) {
            int (*fn_pop)(ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_view_pop");
            if (fn_pop) fn_pop(nv);
            start_crossfade(nv);
        }
        g_navigating_history = false;
        sync_nav_buttons();
    } else if (same_panel && nv) {
        if (target.sub_tag[0] != '\0') {
            void (*fn_push_tag)(ptr, const char*) = dlsym(RTLD_DEFAULT, "adw_navigation_view_push_by_tag");
            if (fn_push_tag) fn_push_tag(nv, target.sub_tag);
        } else {
            ptr (*fn_get_vis)(ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_view_get_visible_page");
            ptr vis = fn_get_vis ? fn_get_vis(nv) : NULL;
            activate_row_by_title(vis ? vis : nv, target.sub_title);
        }
        start_crossfade(nv);
        g_navigating_history = false;
        sync_nav_buttons();
    } else {
        unsigned int (*fn_to)(unsigned int, ptr, ptr) = dlsym(RTLD_DEFAULT, "g_timeout_add");
        DeferredSubCtx* ctx = (DeferredSubCtx*)calloc(1, sizeof(DeferredSubCtx));
        strncpy(ctx->tag, target.sub_tag, sizeof(ctx->tag) - 1);
        strncpy(ctx->title, target.sub_title, sizeof(ctx->title) - 1);
        if (fn_to) fn_to(35, (ptr)open_subpage_deferred_cb, ctx);
        else free(ctx);
        g_navigating_history = false;
    }
}

static void on_back_clicked(ptr btn, ptr user_data) {
    (void)btn; (void)user_data;
    ptr nv = is_showing_panel() ? get_live_nav_view() : NULL;
    if (nv && live_nav_has_prev(nv)) {
        if (g_hist_idx > 0 && strcmp(g_hist[g_hist_idx - 1].panel_id, g_hist[g_hist_idx].panel_id) == 0) {
            navigate_to_history_idx(g_hist_idx - 1);
        } else {
            g_navigating_history = true;
            int (*fn_pop)(ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_view_pop");
            if (fn_pop) fn_pop(nv);
            start_crossfade(nv);
            g_navigating_history = false;
            sync_nav_buttons();
        }
        return;
    }
    if (g_hist_idx > 0) navigate_to_history_idx(g_hist_idx - 1);
}

static void on_fwd_clicked(ptr btn, ptr user_data) {
    (void)btn; (void)user_data;
    if (g_hist_idx < g_hist_len - 1) navigate_to_history_idx(g_hist_idx + 1);
}

static void on_item_clicked(ptr btn, ptr user_data) {
    (void)btn;
    g_user_clicked = true;
    const PanelDef* d = (const PanelDef*)user_data;
    g_navigating_history = true;
    push_hist_entry(d->id, "", "");
    void (*fn_set_active)(ptr, const char*) = dlsym(RTLD_DEFAULT, "cc_panel_list_set_active_panel");
    if (g_panel_list && fn_set_active) fn_set_active(g_panel_list, d->id);
    else if (g_panel_list && fn_g_signal_emit_by_name) fn_g_signal_emit_by_name(g_panel_list, "show-panel", d->id);
    if (g_split_view) switch_without_slide(g_split_view, 1);
    g_navigating_history = false;
    sync_nav_buttons();
}

static void on_show_all_clicked(ptr btn, ptr user_data) {
    (void)btn; (void)user_data;
    g_navigating_history = true;
    push_hist_entry("", "", "");
    if (g_split_view) switch_without_slide(g_split_view, 0);
    g_navigating_history = false;
    sync_nav_buttons();
}

static void on_search_changed(ptr entry, ptr user_data) {
    (void)user_data;
    const char* q = fn_gtk_editable_get_text ? fn_gtk_editable_get_text(entry) : "";
    bool empty = (!q || *q == '\0');
    if (!empty && g_split_view && is_showing_panel()) switch_without_slide(g_split_view, 0);
    for (int i = 0; i < g_item_count; i++) {
        fn_gtk_widget_remove_css_class((*(g_items + i)).btn, "dimmed");
        fn_gtk_widget_remove_css_class((*(g_items + i)).btn, "matched");
        if (empty) continue;
        const char* lbl = get_panel_label((*(g_items + i)).def);
        bool hit = (strcasestr(lbl, q) != NULL) ||
                   (strcasestr((*(g_items + i)).def->id, q) != NULL) ||
                   ((*(g_items + i)).def->keywords && strcasestr((*(g_items + i)).def->keywords, q) != NULL);
        fn_gtk_widget_add_css_class((*(g_items + i)).btn, hit ? "matched" : "dimmed");
    }
}

static void clear_search_focus(ptr widget) {
    ptr (*fn_get_root)(ptr) = dlsym(RTLD_DEFAULT, "gtk_widget_get_root");
    void (*fn_set_focus)(ptr, ptr) = dlsym(RTLD_DEFAULT, "gtk_window_set_focus");
    ptr root = (widget && fn_get_root) ? fn_get_root(widget) : NULL;
    if (root && fn_set_focus) fn_set_focus(root, NULL);
}

static void on_search_stop(ptr entry, ptr user_data) {
    (void)user_data;
    void (*fn_set_text)(ptr, const char*) = dlsym(RTLD_DEFAULT, "gtk_editable_set_text");
    if (fn_set_text) fn_set_text(entry, "");
    clear_search_focus(entry);
}

static void on_grid_pressed(ptr gesture, int n_press, double x, double y, ptr user_data) {
    (void)n_press; (void)x; (void)y; (void)user_data;
    ptr (*fn_get_w)(ptr) = dlsym(RTLD_DEFAULT, "gtk_event_controller_get_widget");
    ptr w = fn_get_w ? fn_get_w(gesture) : NULL;
    if (w) clear_search_focus(w);
}

static void on_nav_btn_destroyed(ptr btn, ptr user_data) {
    (void)user_data;
    for (int i = 0; i < g_nav_btn_count; i++) {
        if (g_nav_btns[i] == btn) g_nav_btns[i][0] = NULL;
        if (g_nav_btns[i][1] == btn) g_nav_btns[i][1] = NULL;
    }
}

static void on_nav_btn_mapped(ptr btn, ptr user_data) {
    (void)btn; (void)user_data;
    sync_nav_buttons();
}

static void on_nav_visible_page_changed(ptr nv, ptr pspec, ptr user_data) {
    (void)pspec; (void)user_data;
    if (!nv) return;
    if (g_navigating_history) return;
    ptr (*fn_get_vis)(ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_view_get_visible_page");
    const char* (*fn_get_tag)(ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_page_get_tag");
    const char* (*fn_get_title)(ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_page_get_title");
    ptr vis = fn_get_vis ? fn_get_vis(nv) : NULL;
    if (!vis) return;
    const char* cur_pid = (g_hist_idx >= 0 && g_hist_idx < g_hist_len) ? g_hist[g_hist_idx].panel_id : "";
    if (!cur_pid || !*cur_pid) return;
    if (live_nav_has_prev(nv)) {
        const char* tag = fn_get_tag ? fn_get_tag(vis) : "";
        const char* ttl = fn_get_title ? fn_get_title(vis) : "";
        push_hist_entry(cur_pid, tag, ttl);
    } else {
        push_hist_entry(cur_pid, "", "");
    }
    start_crossfade(vis);
}





static void inject_osx_header_hb(ptr hb, int mode, ptr nav_view) {
    if (!hb) return;
    int (*fn_get_start)(ptr) = dlsym(RTLD_DEFAULT, "adw_header_bar_get_show_start_title_buttons");
    void (*fn_show_back)(ptr, int) = dlsym(RTLD_DEFAULT, "adw_header_bar_set_show_back_button");
    if (fn_show_back) fn_show_back(hb, 0);
    if (fn_get_start && !fn_get_start(hb)) return;
    if (fn_g_object_get_data(hb, "gnomericks-hdr")) return;
    fn_g_object_set_data(hb, "gnomericks-hdr", (ptr)1);
    fn_gtk_widget_set_size_request(hb, -1, 46);
    if (fn_gtk_widget_get_parent) {
        ptr wh = fn_gtk_widget_get_parent(hb);
        if (wh) fn_gtk_widget_set_size_request(wh, -1, 46);
    }

    bool is_home = (mode == 0);
    ptr left = fn_gtk_box_new(0, 7);
    fn_gtk_widget_set_valign(left, 3);

    ptr nav = fn_gtk_box_new(0, 0);
    fn_gtk_widget_add_css_class(nav, "linked");
    fn_gtk_widget_add_css_class(nav, "osx-nav-grp");
    fn_gtk_widget_set_valign(nav, 3);

    ptr back = fn_gtk_button_new_with_label("◀");
    ptr fwd = fn_gtk_button_new_with_label("▶");
    fn_gtk_widget_set_valign(back, 3);
    fn_gtk_widget_set_valign(fwd, 3);
    {
        int slot = -1;
        for (int i = 0; i < g_nav_btn_count; i++) {
            if (!g_nav_btns[i][0] && !g_nav_btns[i][1]) { slot = i; break; }
        }
        if (slot < 0 && g_nav_btn_count < 32) slot = g_nav_btn_count++;
        if (slot >= 0) {
            void (*fn_weak)(ptr, ptr*) = dlsym(RTLD_DEFAULT, "g_object_add_weak_pointer");
            g_nav_btns[slot][0] = back;
            g_nav_btns[slot][1] = fwd;
            if (fn_weak) {
                fn_weak(back, &g_nav_btns[slot][0]);
                fn_weak(fwd, &g_nav_btns[slot][1]);
            }
        }
        fn_g_signal_connect_data(back, "destroy", (ptr)on_nav_btn_destroyed, NULL, NULL, 0);
        fn_g_signal_connect_data(fwd, "destroy", (ptr)on_nav_btn_destroyed, NULL, NULL, 0);
        fn_g_signal_connect_data(back, "map", (ptr)on_nav_btn_mapped, NULL, NULL, 0);
        fn_g_signal_connect_data(back, "clicked", (ptr)on_back_clicked, NULL, NULL, 0);
        fn_g_signal_connect_data(fwd, "clicked", (ptr)on_fwd_clicked, NULL, NULL, 0);
        if (mode == 2) fn_gtk_widget_set_sensitive(back, 1);
        else sync_nav_buttons();
    }
    fn_gtk_box_append(nav, back);
    fn_gtk_box_append(nav, fwd);

    ptr show_all = fn_gtk_button_new_with_label(g_is_ru ? "Показать все" : "Show All");
    fn_gtk_widget_add_css_class(show_all, "osx-showall");
    fn_gtk_widget_set_valign(show_all, 3);
    fn_gtk_widget_set_sensitive(show_all, is_home ? 0 : 1);
    if (!is_home) fn_g_signal_connect_data(show_all, "clicked", (ptr)on_show_all_clicked, NULL, NULL, 0);

    fn_gtk_box_append(left, nav);
    fn_gtk_box_append(left, show_all);
    fn_adw_header_bar_pack_start(hb, left);

    if (is_home) {
        ptr title_w = fn_gtk_label_new(g_is_ru ? "Системные настройки" : "System Preferences");
        fn_gtk_widget_add_css_class(title_w, "title");
        fn_adw_header_bar_set_title_widget(hb, title_w);
    } else {
        ptr (*fn_get_tw)(ptr) = dlsym(RTLD_DEFAULT, "adw_header_bar_get_title_widget");
        ptr tw = fn_get_tw ? fn_get_tw(hb) : NULL;
        if (tw) fn_gtk_widget_set_valign(tw, 3);
    }

    ptr se = fn_gtk_search_entry_new();
    void (*fn_wchars)(ptr, int) = dlsym(RTLD_DEFAULT, "gtk_editable_set_width_chars");
    if (fn_wchars) fn_wchars(se, 11);
    fn_gtk_widget_set_size_request(se, 148, 26);
    fn_gtk_widget_add_css_class(se, "osx-search");
    fn_gtk_search_entry_set_placeholder_text(se, g_is_ru ? "Поиск" : "Search");
    fn_gtk_widget_set_valign(se, 3);
    fn_adw_header_bar_pack_end(hb, se);
    fn_g_signal_connect_data(se, "search-changed", (ptr)on_search_changed, NULL, NULL, 0);
    fn_g_signal_connect_data(se, "stop-search", (ptr)on_search_stop, NULL, NULL, 0);
}

static void inject_osx_header_mode(ptr root, int mode, ptr nav_view) {
    if (!root || !fn_g_type_name_from_instance) return;
    const char* tn = fn_g_type_name_from_instance(root);
    if (tn && strcmp(tn, "AdwHeaderBar") == 0) {
        inject_osx_header_hb(root, mode, nav_view);
        return;
    }
    if (tn && strcmp(tn, "AdwNavigationView") == 0) {
        ptr (*fn_get_vis)(ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_view_get_visible_page");
        ptr (*fn_prev)(ptr, ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_view_get_previous_page");
        ptr vis = fn_get_vis ? fn_get_vis(root) : NULL;
        int sub_mode = (fn_prev && vis && fn_prev(root, vis)) ? 2 : mode;
        if (vis) inject_osx_header_mode(vis, sub_mode, root);
        return;
    }
    ptr c = fn_gtk_widget_get_first_child(root);
    while (c) {
        inject_osx_header_mode(c, mode, nav_view);
        c = fn_gtk_widget_get_next_sibling(c);
    }
}

static void inject_osx_header(ptr container, bool is_home) {
    inject_osx_header_mode(container, is_home ? 0 : 1, NULL);
}

static void reload_cc_theme_css(ptr prov) {
    ptr (*fn_sm_def)(void) = dlsym(RTLD_DEFAULT, "adw_style_manager_get_default");
    int (*fn_sm_dark)(ptr) = dlsym(RTLD_DEFAULT, "adw_style_manager_get_dark");
    int is_dark = (fn_sm_def && fn_sm_dark) ? fn_sm_dark(fn_sm_def()) : 0;
    const char *btn_g = is_dark ? "linear-gradient(to bottom, #444750 0%, #363941 52%, #2c2f36 100%)" : "linear-gradient(to bottom, #ffffff 0%, #f2f4f7 52%, #e1e4e9 100%)";
    const char *btn_bg = is_dark ? "#363941" : "#f2f4f7";
    const char *btn_hi = is_dark ? "0.16" : "0.88";
    char css[8192];
    snprintf(css, sizeof(css),
        ".osx-pref-band-even { background-color: transparent; border-bottom: 1px solid alpha(currentColor, 0.10); } "
        ".osx-pref-band-odd { background-color: alpha(currentColor, 0.038); border-bottom: 1px solid alpha(currentColor, 0.10); } "
        "button.osx-pref-item { background: none; border: none; box-shadow: none; padding: 7px 4px; border-radius: 9px; transition: opacity 180ms ease, background-color 140ms ease; } "
        "button.osx-pref-item:hover { background-color: alpha(currentColor, 0.07); } "
        "button.osx-pref-item.dimmed { opacity: 0.22; } "
        "button.osx-pref-item.matched { background-color: alpha(@accent_bg_color, 0.16); } "
        "label.osx-pref-lbl { font-size: 13px; line-height: 1.2; } "
        "headerbar .osx-nav-grp > button, headerbar button.osx-showall, headerbar .osx-nav-grp > button:hover, headerbar button.osx-showall:hover, headerbar .osx-nav-grp > button:disabled, headerbar button.osx-showall:disabled, headerbar .osx-nav-grp > button:backdrop, headerbar button.osx-showall:backdrop { min-height: 24px; padding: 1px 7px; font-size: 13px; border-radius: 5px; transition: none; background-image: %s; background-color: %s; color: @window_fg_color; border: 1px solid alpha(#000000, 0.36); box-shadow: inset 0 1px 0 alpha(#ffffff, %s), 0 1px 1px alpha(#000000, 0.12); } "
        "headerbar .osx-nav-grp > button:disabled, headerbar button.osx-showall:disabled, headerbar .osx-nav-grp > button:disabled label, headerbar button.osx-showall:disabled label { color: alpha(@window_fg_color, 0.38); opacity: 1; filter: none; } "
        "headerbar .osx-nav-grp > button, headerbar .osx-nav-grp > button:hover, headerbar .osx-nav-grp > button:disabled, headerbar .osx-nav-grp > button:backdrop { min-width: 20px; min-height: 24px; padding: 1px 3px; font-size: 11px; } "
        "headerbar .osx-nav-grp > button:first-child, headerbar .osx-nav-grp > button:first-child:hover, headerbar .osx-nav-grp > button:first-child:disabled { border-radius: 6px 0 0 6px; border-right: none; } "
        "headerbar .osx-nav-grp > button:last-child, headerbar .osx-nav-grp > button:last-child:hover, headerbar .osx-nav-grp > button:last-child:disabled { border-radius: 0 6px 6px 0; border-left: none; margin-left: 0; background-image: linear-gradient(to bottom, transparent 0px, transparent 3px, alpha(#000000, 0.32) 3px, alpha(#000000, 0.32) 19px, transparent 23px, transparent 100%%), %s; background-size: 1px 100%%, auto; background-position: left center, center; background-repeat: no-repeat, no-repeat; } "
        "headerbar .osx-nav-grp > button:not(:disabled):active, headerbar button.osx-showall:not(:disabled):active { background-image: linear-gradient(to bottom, color-mix(in srgb, @window_bg_color 74%%, #525763) 0%%, color-mix(in srgb, @window_bg_color 84%%, #6e7480) 100%%); box-shadow: inset 0 1px 3px alpha(#000000, 0.28); } "
        "headerbar button.osx-showall, headerbar button.osx-showall:hover, headerbar button.osx-showall:disabled { min-height: 24px; padding: 1px 7px; border-radius: 5px; } "
        "headerbar button.osx-showall label { font-size: 13px; font-weight: 500; padding: 0; margin: 0; } "
        "window toolbarview > .top-bar, window toolbarview > .top-bar > *, window toolbarview > .top-bar > windowhandle, window toolbarview > .top-bar > windowhandle > *, window headerbar, window .sidebar-pane headerbar, window .content-pane headerbar { min-height: 46px; padding-top: 0; padding-bottom: 0; margin-top: 0; margin-bottom: 0; } "
        "window toolbarview > .top-bar headerbar > windowhandle > box, window headerbar > windowhandle > box, window headerbar > windowhandle > centerbox { padding-top: 0; padding-bottom: 0; margin-top: 0; margin-bottom: 0; } "
        "headerbar .title { font-size: 13.5px; line-height: 1.0; margin: 0; padding: 0; } "
        "headerbar viewswitcher, headerbar .viewswitcher { margin-top: 9px; margin-bottom: 9px; min-height: 24px; } "
        "headerbar viewswitcher button, headerbar .viewswitcher button, headerbar viewswitcher button:checked, headerbar .viewswitcher button:checked { min-height: 24px; padding: 1px 8px; font-size: 12px; } "
        "headerbar viewswitcher button image, headerbar .viewswitcher button image { -gtk-icon-size: 14px; } "
        "headerbar entry.osx-search { min-height: 26px; margin-top: 2px; margin-bottom: 0; border-radius: 13px; padding: 0 10px; font-size: 13px; background-image: none; background-color: color-mix(in srgb, @window_bg_color 88%%, #ffffff); color: @window_fg_color; border: 1px solid alpha(#000000, 0.40); box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.22), 0 1px 0 alpha(#ffffff, 0.40); } "
        "headerbar entry.osx-search > text { min-height: 0; padding: 0; background: transparent; color: @window_fg_color; }",
        btn_g, btn_bg, btn_hi, btn_g);
    fn_gtk_css_provider_load_from_string(prov, css);
}
static void on_cc_dark_changed(ptr sm, ptr pspec, ptr prov) { (void)sm; (void)pspec; reload_cc_theme_css(prov); }

static ptr build_osx_grid(ptr display) {
    if (!g_items) g_items = (GridItem*)calloc(32, sizeof(GridItem));
    ptr prov = fn_gtk_css_provider_new();
    reload_cc_theme_css(prov);
    ptr (*fn_sm_def)(void) = dlsym(RTLD_DEFAULT, "adw_style_manager_get_default");
    if (fn_sm_def) fn_g_signal_connect_data(fn_sm_def(), "notify::dark", (ptr)on_cc_dark_changed, prov, NULL, 0);
    fn_gtk_style_context_add_provider_for_display(display, prov, 1000);

    ptr grid = fn_gtk_box_new(1, 0);
    fn_gtk_widget_set_vexpand(grid, 1);
    ptr (*fn_click_new)(void) = dlsym(RTLD_DEFAULT, "gtk_gesture_click_new");
    void (*fn_add_ctrl)(ptr, ptr) = dlsym(RTLD_DEFAULT, "gtk_widget_add_controller");
    if (fn_click_new && fn_add_ctrl) {
        ptr gc = fn_click_new();
        fn_g_signal_connect_data(gc, "pressed", (ptr)on_grid_pressed, NULL, NULL, 0);
        fn_add_ctrl(grid, gc);
    }
    g_item_count = 0;

    ptr theme = fn_gtk_icon_theme_get_for_display(display);
    int idx = 0;
    for (int b = 0; b < 4; b++) {
        ptr band = fn_gtk_box_new(0, 4);
        fn_gtk_widget_set_hexpand(band, 1);
        fn_gtk_widget_set_vexpand(band, 1);
        fn_gtk_widget_add_css_class(band, (b % 2 == 0) ? "osx-pref-band-even" : "osx-pref-band-odd");

        ptr inner = fn_gtk_box_new(0, 6);
        fn_gtk_widget_set_margin_start(inner, 16);
        fn_gtk_widget_set_margin_end(inner, 16);
        fn_gtk_widget_set_margin_top(inner, 8);
        fn_gtk_widget_set_margin_bottom(inner, 8);
        fn_gtk_widget_set_valign(inner, 3);

        int per_row = (b < 3) ? 6 : 5;
        for (int i = 0; i < per_row; i++) {
            const PanelDef* d = (BANDS_FLAT + idx);
            idx++;
            if (!d->id) break;
            const char* icon = "application-x-executable";
            if (d->icon0 && fn_gtk_icon_theme_has_icon(theme, d->icon0)) icon = d->icon0;
            else if (d->icon1 && fn_gtk_icon_theme_has_icon(theme, d->icon1)) icon = d->icon1;
            else if (d->icon2 && fn_gtk_icon_theme_has_icon(theme, d->icon2)) icon = d->icon2;

            ptr vbox = fn_gtk_box_new(1, 6);
            fn_gtk_widget_set_halign(vbox, 3);
            fn_gtk_widget_set_valign(vbox, 1);

            ptr img = fn_gtk_image_new_from_icon_name(icon);
            fn_gtk_image_set_pixel_size(img, 54);
            fn_gtk_widget_set_halign(img, 3);

            ptr lbl = fn_gtk_label_new(get_panel_label(d));
            fn_gtk_label_set_justify(lbl, 2);
            fn_gtk_widget_add_css_class(lbl, "osx-pref-lbl");
            fn_gtk_widget_set_halign(lbl, 3);

            fn_gtk_box_append(vbox, img);
            fn_gtk_box_append(vbox, lbl);

            ptr btn = fn_gtk_button_new();
            fn_gtk_button_set_child(btn, vbox);
            fn_gtk_widget_set_size_request(btn, 104, -1);
            fn_gtk_widget_set_valign(btn, 1);
            fn_gtk_widget_add_css_class(btn, "flat");
            fn_gtk_widget_add_css_class(btn, "osx-pref-item");
            fn_g_signal_connect_data(btn, "clicked", (ptr)on_item_clicked, (ptr)d, NULL, 0);

            if (g_item_count < 32) {
                (g_items + g_item_count)->btn = btn;
                (g_items + g_item_count)->def = d;
                g_item_count++;
            }
            fn_gtk_box_append(inner, btn);
        }
        fn_gtk_box_append(band, inner);
        fn_gtk_box_append(grid, band);
    }
    return grid;
}

static void on_collapsed_notify(ptr split_view, ptr pspec, ptr user_data) {
    (void)pspec; (void)user_data;
    if (real_set_collapsed) real_set_collapsed(split_view, 1);
}

static void on_nav_view_pushed(ptr nav_view, ptr user_data) {
    (void)user_data;
    ptr (*fn_get_vis)(ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_view_get_visible_page");
    ptr page = (nav_view && fn_get_vis) ? fn_get_vis(nav_view) : NULL;
    if (page) inject_osx_header_mode(page, 2, nav_view);
    start_crossfade(nav_view);
}

static void on_nav_view_popped(ptr nav_view, ptr page, ptr user_data) {
    (void)page; (void)user_data;
    start_crossfade(nav_view);
    sync_nav_buttons();
}

static void hook_all_nav_views(ptr root) {
    if (!root || !fn_g_type_name_from_instance) return;
    const char* tn = fn_g_type_name_from_instance(root);
    if (tn && strcmp(tn, "AdwNavigationView") == 0) {
        if (!fn_g_object_get_data(root, "gnomericks-nv-hooked")) {
            fn_g_object_set_data(root, "gnomericks-nv-hooked", (ptr)1);
            fn_g_signal_connect_data(root, "pushed", (ptr)on_nav_view_pushed, NULL, NULL, 0);
            fn_g_signal_connect_data(root, "popped", (ptr)on_nav_view_popped, NULL, NULL, 0);
            fn_g_signal_connect_data(root, "notify::visible-page", (ptr)on_nav_visible_page_changed, NULL, NULL, 0);
        }
        ptr (*fn_get_vis)(ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_view_get_visible_page");
        ptr vis = fn_get_vis ? fn_get_vis(root) : NULL;
        if (vis) inject_osx_header_mode(vis, 1, root);
    }
    ptr c = fn_gtk_widget_get_first_child(root);
    while (c) {
        hook_all_nav_views(c);
        c = fn_gtk_widget_get_next_sibling(c);
    }
}

static void (*real_nav_push)(ptr, ptr) = NULL;
static void (*real_nav_push_tag)(ptr, const char*) = NULL;

void adw_navigation_view_push(ptr nav_view, ptr page) {
    init_syms();
    if (!real_nav_push) real_nav_push = dlsym(RTLD_NEXT, "adw_navigation_view_push");
    if (real_nav_push) {
        ptr (*fn_settings)(void) = dlsym(RTLD_DEFAULT, "gtk_settings_get_default");
        void (*fn_gset)(ptr, const char*, ...) = dlsym(RTLD_DEFAULT, "g_object_set");
        ptr st = fn_settings ? fn_settings() : NULL;
        if (st && fn_gset) fn_gset(st, "gtk-enable-animations", 0, NULL);
        real_nav_push(nav_view, page);
        /* keep gtk-enable-animations disabled to prevent sideways slide */
        start_crossfade(nav_view);
    }
    inject_osx_header_mode(page, 2, nav_view);
}

void adw_navigation_view_push_by_tag(ptr nav_view, const char* tag) {
    init_syms();
    if (!real_nav_push_tag) real_nav_push_tag = dlsym(RTLD_NEXT, "adw_navigation_view_push_by_tag");
    if (real_nav_push_tag) {
        ptr (*fn_settings)(void) = dlsym(RTLD_DEFAULT, "gtk_settings_get_default");
        void (*fn_gset)(ptr, const char*, ...) = dlsym(RTLD_DEFAULT, "g_object_set");
        ptr st = fn_settings ? fn_settings() : NULL;
        if (st && fn_gset) fn_gset(st, "gtk-enable-animations", 0, NULL);
        real_nav_push_tag(nav_view, tag);
        /* keep gtk-enable-animations disabled to prevent sideways slide */
        start_crossfade(nav_view);
    }
    ptr (*fn_get_vis)(ptr) = dlsym(RTLD_DEFAULT, "adw_navigation_view_get_visible_page");
    ptr page = (nav_view && fn_get_vis) ? fn_get_vis(nav_view) : NULL;
    if (page) inject_osx_header_mode(page, 2, nav_view);
}

void adw_navigation_split_view_set_collapsed(ptr split_view, int collapsed) {
    (void)collapsed;
    init_syms();
    if (!real_set_collapsed) real_set_collapsed = dlsym(RTLD_NEXT, "adw_navigation_split_view_set_collapsed");
    if (real_set_collapsed) real_set_collapsed(split_view, 1);
}

void adw_navigation_split_view_set_sidebar(ptr split_view, ptr sidebar) {
    init_syms();
    if (!real_set_sidebar) real_set_sidebar = dlsym(RTLD_NEXT, "adw_navigation_split_view_set_sidebar");
    if (!real_set_collapsed) real_set_collapsed = dlsym(RTLD_NEXT, "adw_navigation_split_view_set_collapsed");
    if (!real_set_show_content) real_set_show_content = dlsym(RTLD_NEXT, "adw_navigation_split_view_set_show_content");

    g_split_view = split_view;
    real_set_sidebar(split_view, sidebar);
    real_set_collapsed(split_view, 1);
    real_set_show_content(split_view, 0);
    fn_g_signal_connect_data(split_view, "notify::collapsed", (ptr)on_collapsed_notify, NULL, NULL, 0);

    g_panel_list = find_by_type(sidebar, "CcPanelList");
    ptr tv = find_by_type(sidebar, "AdwToolbarView");
    ptr hb = find_by_type(sidebar, "AdwHeaderBar");
    ptr p = split_view;
    ptr win = NULL;
    while (p) {
        const char* tn = fn_g_type_name_from_instance(p);
        if (tn && strcmp(tn, "CcWindow") == 0) { win = p; break; }
        p = fn_gtk_widget_get_parent ? fn_gtk_widget_get_parent(p) : NULL;
    }
    g_user_clicked = false;
    memset(&g_hist[0], 0, sizeof(HistEntry));
    g_navigating_history = false;
    g_hist_len = 1;
    g_hist_idx = 0;
    g_nav_btn_count = 0;
    if (win) {
        void (*fn_set_res)(ptr, int) = dlsym(RTLD_DEFAULT, "gtk_window_set_resizable");
        fn_gtk_window_set_default_size(win, 764, 580);
        if (fn_set_res) fn_set_res(win, 0);
        fn_gtk_window_set_title(win, g_is_ru ? "Системные настройки" : "System Preferences");
    }
    if (hb) {
        ptr sb = find_by_type(hb, "GtkToggleButton");
        if (sb) fn_gtk_widget_set_visible(sb, 0);
        ptr mb = find_by_type(hb, "GtkMenuButton");
        if (mb) fn_gtk_widget_set_visible(mb, 0);
        inject_osx_header(sidebar, true);
    }
    if (tv) {
        void (*fn_set_tbs)(ptr, int) = dlsym(RTLD_DEFAULT, "adw_toolbar_view_set_top_bar_style");
        if (fn_set_tbs) fn_set_tbs(tv, 0);
        ptr disp = fn_gtk_widget_get_display(tv);
        ptr grid = build_osx_grid(disp);
        ptr sw = find_by_type(tv, "GtkScrolledWindow");
        void (*fn_sw_set_child)(ptr, ptr) = dlsym(RTLD_DEFAULT, "gtk_scrolled_window_set_child");
        if (sw && fn_sw_set_child && g_panel_list) {
            ptr (*fn_ref)(ptr) = dlsym(RTLD_DEFAULT, "g_object_ref");
            ptr (*fn_unref)(ptr) = dlsym(RTLD_DEFAULT, "g_object_unref");
            if (fn_ref) fn_ref(g_panel_list);
            fn_sw_set_child(sw, NULL);
            ptr holder = fn_gtk_box_new(1, 0);
            fn_gtk_widget_set_vexpand(holder, 1);
            fn_gtk_widget_set_visible(g_panel_list, 0);
            fn_gtk_box_append(holder, g_panel_list);
            fn_gtk_box_append(holder, grid);
            fn_sw_set_child(sw, holder);
            if (fn_unref) fn_unref(g_panel_list);
        } else {
            fn_adw_toolbar_view_set_content(tv, grid);
        }
    }
}

void adw_navigation_split_view_set_show_content(ptr split_view, int show_content) {
    init_syms();
    if (!real_set_show_content) real_set_show_content = dlsym(RTLD_NEXT, "adw_navigation_split_view_set_show_content");
    if (real_set_show_content) real_set_show_content(split_view, g_user_clicked ? show_content : 0);
}

static int apply_win_size_cb(ptr win) {
    if (win && fn_gtk_window_set_default_size) {
        fn_gtk_window_set_default_size(win, 764, 580);
    }
    return 0;
}

void adw_navigation_split_view_set_content(ptr split_view, ptr content) {
    init_syms();
    if (!real_set_content) real_set_content = dlsym(RTLD_NEXT, "adw_navigation_split_view_set_content");
    if (!real_set_collapsed) real_set_collapsed = dlsym(RTLD_NEXT, "adw_navigation_split_view_set_collapsed");
    if (!real_set_show_content) real_set_show_content = dlsym(RTLD_NEXT, "adw_navigation_split_view_set_show_content");

    g_split_view = split_view;
    real_set_content(split_view, content);
    real_set_collapsed(split_view, 1);
    real_set_show_content(split_view, g_user_clicked ? 1 : 0);

    ptr (*fn_get_root)(ptr) = dlsym(RTLD_DEFAULT, "gtk_widget_get_root");
    ptr (*fn_set_res)(ptr, int) = dlsym(RTLD_DEFAULT, "gtk_window_set_resizable");
    ptr root = fn_get_root ? fn_get_root(split_view) : NULL;
    if (root) {
        void (*fn_set_focus)(ptr, ptr) = dlsym(RTLD_DEFAULT, "gtk_window_set_focus");
        if (fn_set_focus) fn_set_focus(root, NULL);
        if (!fn_g_object_get_data(root, "gnomericks-unfocus-gc")) {
            fn_g_object_set_data(root, "gnomericks-unfocus-gc", (ptr)1);
            ptr (*fn_click_new)(void) = dlsym(RTLD_DEFAULT, "gtk_gesture_click_new");
            void (*fn_set_phase)(ptr, int) = dlsym(RTLD_DEFAULT, "gtk_event_controller_set_propagation_phase");
            void (*fn_add_ctrl)(ptr, ptr) = dlsym(RTLD_DEFAULT, "gtk_widget_add_controller");
            if (fn_click_new && fn_add_ctrl) {
                ptr gc = fn_click_new();
                if (fn_set_phase) fn_set_phase(gc, 1);
                fn_g_signal_connect_data(gc, "pressed", (ptr)on_grid_pressed, NULL, NULL, 0);
                fn_add_ctrl(root, gc);
            }
        }
        fn_gtk_window_set_default_size(root, 764, 580);
        if (fn_set_res) fn_set_res(root, 0);
        fn_gtk_window_set_title(root, g_is_ru ? "Системные настройки" : "System Preferences");
        unsigned int (*fn_to)(unsigned int, ptr, ptr) = dlsym(RTLD_DEFAULT, "g_timeout_add");
        if (fn_to) fn_to(30, (ptr)apply_win_size_cb, root);
    }
    hook_all_nav_views(content);
    ptr hb = find_by_type(content, "AdwHeaderBar");
    if (hb) inject_osx_header(content, false);
    unsigned int (*fn_timeout)(unsigned int, ptr, ptr) = dlsym(RTLD_DEFAULT, "g_timeout_add");
    if (fn_timeout && content) {
        int (*cb)(ptr) = ({ int _f(ptr c) { hook_all_nav_views(c); inject_osx_header(c, false); return 0; } _f; });
        fn_timeout(40, (ptr)cb, content);
    }
}
