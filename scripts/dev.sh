#!/usr/bin/env bash
# Start a nested GNOME Shell with Edgar enabled.
#
# The nested Shell gets its own D-Bus session and its own dconf database
# (~/.config/dconf/edgar_dev), so nothing here changes the real session's settings.
# It loads Edgar from dist/ through its own data folder (.dev/dev-data), not from
# ~/.local/share, so an installed Edgar neither loads here nor changes.
# The installed Edgar in the real session catches its shortcut before the devkit window
# sees it, so the nested Shell uses another one: Super+Shift+Ctrl+F, or EDGAR_DEV_HOTKEY.
# It still shares /run/user/$UID with the real session, so it must not mount
# anything there: scripts/dev-bus/bus.conf masks the document portal and
# GVFS_DISABLE_FUSE stops gvfsd from mounting /run/user/$UID/gvfs.
# Output goes to the terminal and to .dev/shell.log.
#
# EDGAR_DEVKIT_ARGS passes arguments to the devkit window, e.g. "--add-monitor" for a second monitor.
# EDGAR_SCALE and EDGAR_MODE set the second monitor's scale and mode once the Shell is up
# (scripts/dev-scale.sh). The nested bus address goes to .dev/dev-bus-address for that script.
set -euo pipefail

cd "$(dirname "$0")/.."

UUID=edgar@thomasaull.de
LOG_FILE=.dev/shell.log

if [[ ! -x /usr/libexec/mutter-devkit ]]; then
    echo "Missing /usr/libexec/mutter-devkit. Install it: rpm-ostree install mutter-devkit (then reboot)." >&2
    exit 1
fi
if ! command -v dbus-run-session > /dev/null; then
    echo "Missing dbus-run-session. Install it: rpm-ostree install dbus-daemon (then reboot)." >&2
    exit 1
fi

just build
DEV_DATA="$PWD/.dev/dev-data"
mkdir -p "$DEV_DATA/gnome-shell/extensions"
ln -sfn "$PWD/dist" "$DEV_DATA/gnome-shell/extensions/$UUID"
export XDG_DATA_HOME="$DEV_DATA"
export EDGAR_DEV_HOTKEY="${EDGAR_DEV_HOTKEY:-<Super><Shift><Control>f}"

export DCONF_PROFILE="$PWD/scripts/dconf-profile"
export EDGAR_UUID="$UUID"
export GVFS_DISABLE_FUSE=1

BUS_FILE="$PWD/.dev/dev-bus-address"
trap 'rm -f "$BUS_FILE"' EXIT

dbus-run-session --config-file="$PWD/scripts/dev-bus/bus.conf" -- bash -e -c '
    echo "$DBUS_SESSION_BUS_ADDRESS" > "$1"
    gsettings set org.gnome.shell disable-user-extensions false
    gsettings set org.gnome.shell enabled-extensions "[\"$EDGAR_UUID\"]"
    gsettings set org.gnome.shell welcome-dialog-last-shown-version "999"
    gsettings --schemadir dist/schemas set org.gnome.shell.extensions.edgar toggle-measure "[\"$EDGAR_DEV_HOTKEY\"]"
    if [[ -n ${EDGAR_SCALE:-} ]]; then
        scripts/dev-scale.sh "$EDGAR_SCALE" "$EDGAR_MODE" &
    fi
    exec gnome-shell --devkit ${EDGAR_DEVKIT_ARGS:+--devkit-args="$EDGAR_DEVKIT_ARGS"} --wayland
' _ "$BUS_FILE" 2>&1 | tee "$LOG_FILE"
