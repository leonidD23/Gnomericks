#!/usr/bin/env python3
import configparser, json, os, re, shutil, subprocess, sys, time
import xml.etree.ElementTree as ET

EXT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_JSON = os.path.join(EXT_DIR, "panels-data.json")
C_SRC = os.path.join(EXT_DIR, "gnomericks-cc.c")
SO_OUT = os.path.join(EXT_DIR, "libgnomericks-cc.so")
GCC_BIN = "/usr/bin/gnome-control-center"

REQUIRED_BINS = {
    "gnome-control-center": "gnome-control-center",
    "gresource": "libglib2.0-dev-bin",
    "gcc": "gcc",
}
REQUIRED_DEBS = ["gnome-control-center", "gcc", "libc6-dev", "libadwaita-1-0", "libgtk-4-1"]


def check_dependencies():
    missing = []
    for bin_name, pkg_name in REQUIRED_BINS.items():
        if not shutil.which(bin_name):
            missing.append(pkg_name)
    if shutil.which("dpkg-query"):
        for pkg in REQUIRED_DEBS:
            res = subprocess.run(
                ["dpkg-query", "-W", "-f=${Status}", pkg],
                stdout=subprocess.PIPE,
                stderr=subprocess.DEVNULL,
                text=True,
            )
            if "install ok installed" not in res.stdout:
                missing.append(pkg)
    return sorted(set(missing))


def get_gcc_mtime():
    try:
        return int(os.path.getmtime(GCC_BIN))
    except OSError:
        return 0


def get_available_panels():
    out = subprocess.check_output([GCC_BIN, "--list"], text=True)
    return [line.strip() for line in out.splitlines() if line.strip() and not line.strip().endswith(":")]


def get_desktop_meta(panel_id):
    for p in (
        f"/usr/share/applications/gnome-{panel_id}-panel.desktop",
        f"/usr/share/applications/{panel_id}.desktop",
    ):
        if os.path.isfile(p):
            cp = configparser.ConfigParser(interpolation=None)
            cp.read(p, encoding="utf-8")
            if "Desktop Entry" in cp:
                de = cp["Desktop Entry"]
                return (
                    de.get("Name", panel_id.capitalize()),
                    de.get("Name[ru]", ""),
                    de.get("Icon", f"org.gnome.Settings-{panel_id}-symbolic"),
                    de.get("Keywords", ""),
                )
    return (panel_id.capitalize(), "", f"org.gnome.Settings-{panel_id}-symbolic", "")


def extract_ui_schema():
    res_list = subprocess.check_output(["gresource", "list", GCC_BIN], text=True).splitlines()
    ui_paths = [p.strip() for p in res_list if p.strip().endswith(".ui")]
    extracted = {}
    for up in ui_paths:
        parts = up.split("/")
        if len(parts) < 6:
            continue
        panel_id = parts[4]
        xml_txt = subprocess.check_output(["gresource", "extract", GCC_BIN, up], text=True)
        root = ET.fromstring(xml_txt)
        groups = []
        for grp in root.iter("object"):
            if grp.attrib.get("class") != "AdwPreferencesGroup":
                continue
            gprops = {p.attrib["name"]: (p.text or "") for p in grp.findall("property")}
            gtitle = gprops.get("title", "")
            rows = []
            for child_obj in grp.iter("object"):
                cls = child_obj.attrib.get("class", "")
                if cls not in ("AdwSwitchRow", "AdwSpinRow", "AdwComboRow", "AdwActionRow", "CcIllustratedRow"):
                    continue
                rprops = {p.attrib["name"]: (p.text or "") for p in child_obj.findall("property")}
                rtitle = rprops.get("title", "")
                rsub = rprops.get("subtitle", "")
                has_radio = any(c.attrib.get("class") == "GtkCheckButton" for c in child_obj.iter("object"))
                has_scale = any(c.attrib.get("class") == "GtkScale" for c in child_obj.iter("object"))
                kind = "radio" if has_radio else ("scale" if has_scale else cls)
                if rtitle:
                    rows.append({"kind": kind, "id": child_obj.attrib.get("id", ""), "title": rtitle, "subtitle": rsub})
            if gtitle or rows:
                groups.append({"title": gtitle, "rows": rows})
        if groups:
            extracted.setdefault(panel_id, []).append({"ui": parts[-1], "groups": groups})
    return extracted


def sync_c_source_and_build(available_panels):
    with open(C_SRC, "r", encoding="utf-8") as f:
        src = f.read()
    existing_ids = set(re.findall(r'\{\s*"([a-z0-9-]+)"\s*,', src))
    added = []
    marker = "    {NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0}\n};"
    for pid in available_panels:
        if pid in existing_ids:
            continue
        en_lbl, ru_lbl, icon, kw = get_desktop_meta(pid)
        ru_c = f'"{ru_lbl}"' if ru_lbl else "NULL"
        entry = f'    {{"{pid}", "{en_lbl}", {ru_c}, "{en_lbl}", "{icon}", "preferences-system-symbolic", "{kw}", 3}},\n'
        if marker in src:
            src = src.replace(marker, entry + marker, 1)
            added.append(pid)
    if added:
        with open(C_SRC, "w", encoding="utf-8") as f:
            f.write(src)
    subprocess.run(["gcc", "-O2", "-shared", "-fPIC", C_SRC, "-o", SO_OUT, "-ldl"], check=True)
    return added


def sync_launchers():
    schema_dir = os.path.join(EXT_DIR, "schemas")
    res = subprocess.run(
        ["gsettings", "--schemadir", schema_dir, "get", "org.gnome.shell.extensions.gnomericks", "enable-system-prefs"],
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
    )
    enabled = res.stdout.strip() != "false"
    home = os.path.expanduser("~")
    bin_dir = os.path.join(home, ".local", "bin")
    apps_dir = os.path.join(home, ".local", "share", "applications")
    dbus_dir = os.path.join(home, ".local", "share", "dbus-1", "services")
    wrap_path = os.path.join(bin_dir, "gnome-control-center")
    desk_path = os.path.join(apps_dir, "org.gnome.Settings.desktop")
    svc_path = os.path.join(dbus_dir, "org.gnome.Settings.service")

    if enabled:
        for d in (bin_dir, apps_dir, dbus_dir):
            os.makedirs(d, exist_ok=True)
        with open(wrap_path, "w", encoding="utf-8") as f:
            f.write(
                "#!/bin/sh\n"
                'SO="$HOME/.local/share/gnome-shell/extensions/gnomericks@local/libgnomericks-cc.so"\n'
                'ENABLED="$(gsettings --schemadir "$HOME/.local/share/gnome-shell/extensions/gnomericks@local/schemas" get org.gnome.shell.extensions.gnomericks enable-system-prefs 2>/dev/null)"\n'
                'if [ -f "$SO" ] && [ "$ENABLED" != "false" ]; then\n'
                '    export LD_PRELOAD="$SO${LD_PRELOAD:+:$LD_PRELOAD}"\n'
                "    gsettings set org.gnome.ControlCenter last-panel '' 2>/dev/null || true\n"
                "fi\n"
                'exec /usr/bin/gnome-control-center "$@"\n'
            )
        os.chmod(wrap_path, 0o755)
        with open(desk_path, "w", encoding="utf-8") as f:
            f.write(
                "[Desktop Entry]\nName=System Preferences\nName[ru]=Системные настройки\n"
                f"Comment=OS X System Preferences\nExec={wrap_path}\nIcon=org.gnome.Settings\n"
                "Terminal=false\nType=Application\nStartupNotify=true\nCategories=GNOME;GTK;Settings;\n"
                "OnlyShowIn=GNOME;\nKeywords=Preferences;Settings;\n"
            )
        with open(svc_path, "w", encoding="utf-8") as f:
            f.write(f"[D-BUS Service]\nName=org.gnome.Settings\nExec={wrap_path} --gapplication-service\n")
    else:
        for p in (wrap_path, desk_path, svc_path):
            if os.path.exists(p):
                os.remove(p)
    if shutil.which("update-desktop-database"):
        subprocess.run(["update-desktop-database", apps_dir], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def main():
    missing = check_dependencies()
    if missing:
        print(f"Missing packages: {' '.join(missing)} (sudo apt install {' '.join(missing)})", file=sys.stderr)
        sys.exit(1)
    panels = get_available_panels()
    ui_map = extract_ui_schema()
    added = sync_c_source_and_build(panels)
    sync_launchers()
    data = {
        "gcc_mtime": get_gcc_mtime(),
        "so_mtime": int(os.path.getmtime(SO_OUT)) if os.path.isfile(SO_OUT) else 0,
        "deps_ok": True,
        "added_panels": added,
        "synced_at": int(time.time()),
        "panels": panels,
        "ui_map": ui_map,
    }
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    extra = f", +{len(added)} new" if added else ""
    print(f"Synced {len(panels)} panels{extra}, deps OK, rebuilt libgnomericks-cc.so")


if __name__ == "__main__":
    main()
