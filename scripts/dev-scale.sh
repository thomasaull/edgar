#!/usr/bin/env bash
# Set the second monitor of the nested Shell (`just dev-multi`) to a mode and scale.
# Usage: scripts/dev-scale.sh SCALE MODE, e.g. scripts/dev-scale.sh 1.5 1440x810
#
# By default the devkit resizes its monitors to its window, and each resize resets the scale.
# Its "Emulate Monitor Modes" switch gives the monitors fixed modes instead. This script turns
# the switch on over D-Bus, waits for the devkit to recreate the monitors, then runs gdctl.
#
# It always uses the bus address in .dev/dev-bus-address, never the bus of the real session.
set -euo pipefail

scale=${1:?Missing scale, e.g. 1.5}
mode=${2:?Missing mode, e.g. 1440x810}
cd "$(dirname "$0")/.."

test -s .dev/dev-bus-address || { echo "No nested Shell is running. Start it with just dev-multi." >&2; exit 1; }
export DBUS_SESSION_BUS_ADDRESS="$(cat .dev/dev-bus-address)"

SWITCH=toggle_emulate_monitor_modes
call() { gdbus call --session --timeout 2 "$@"; }
actions() { call -d "$1" -o /org/gnome/Mutter/Mdk -m "org.gtk.Actions.$2" "${@:3}"; }

# The devkit is the connection that exports the switch. Gnome Shell starts it after a moment.
find_devkit() {
    local name
    for name in $(call -d org.freedesktop.DBus -o /org/freedesktop/DBus -m org.freedesktop.DBus.ListNames |
        grep -oE ':[0-9]+\.[0-9]+'); do
        if actions "$name" Describe "$SWITCH" > /dev/null 2>&1; then
            echo "$name"
            return
        fi
    done
    return 1
}

# Fixed modes mean a long mode list. A resizable monitor has only its current size.
fixed_monitors() { gdctl show --verbose 2> /dev/null | grep -cE 'Modes \(([2-9]|[0-9]{2,})\)' || true; }

devkit=
for _ in {1..60}; do
    devkit=$(find_devkit) && break
    sleep 0.5
done
[[ -n $devkit ]] || { echo "[dev-scale] Could not find the devkit on the nested bus." >&2; exit 1; }

if [[ $(actions "$devkit" Describe "$SWITCH") != *"[<true>]"* ]]; then
    echo "[dev-scale] Turning on Emulate Monitor Modes"
    actions "$devkit" SetState "$SWITCH" '<true>' '{}' > /dev/null
fi
for _ in {1..40}; do
    [[ $(fixed_monitors) -ge 2 ]] && break
    sleep 0.25
done
[[ $(fixed_monitors) -ge 2 ]] || { gdctl show; echo "[dev-scale] Expected two monitors with fixed modes." >&2; exit 1; }

# The devkit renames its monitors when it recreates them. Read the names in layout order.
mapfile -t monitors < <(gdctl show | awk '/^Logical monitors:/ {l = 1} l && match($0, /Meta-[0-9]+/) {print substr($0, RSTART, RLENGTH)}')
[[ ${#monitors[@]} -ge 2 ]] || { gdctl show; echo "[dev-scale] Expected two monitors." >&2; exit 1; }

if ! gdctl set --logical-monitor --primary --monitor "${monitors[0]}" --scale 1 \
    --logical-monitor --monitor "${monitors[1]}" --mode "$mode@60.000" --scale "$scale" \
    --right-of "${monitors[0]}"; then
    gdctl show --verbose
    echo "[dev-scale] Mutter rejected $scale at $mode. Pick a mode and scale from the list above." >&2
    exit 1
fi
echo "[dev-scale] ${monitors[1]}: $mode at scale $scale"
