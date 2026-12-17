#!/usr/bin/env bash
# Run one headless test in a private GNOME Shell: run.sh <test> [scale] [where]
#
# <test> is a file in this folder without .js, for example `tools`. Without a scale, the Shell has
# one 1280x800 monitor. With a scale, it adds a 2560x1600 monitor at that scale, placed `where`
# (right-of or below) the first one.
#
# Run it from the project root after `just build`. It never touches the desktop session: the Shell
# gets its own D-Bus session, home folder and settings. Logs go to .dev/headless/.
set -euo pipefail
umask 077

name=${1:?Missing test name}
scale=${2:-}
where=${3:-right-of}
export EDGAR_UUID=edgar@thomasaull.de TEST_UUID=test@edgar.test
tests="$PWD/tests/headless"
[[ -f "$tests/$name.js" ]] || { echo "No test $tests/$name.js" >&2; exit 1; }

logs="$PWD/.dev/headless"
mkdir -p "$logs"
exec 9>"$logs/lock"
flock -n 9 || { echo "Another headless test is running." >&2; exit 1; }

work=$(mktemp -d "$logs/test.XXXXXX")
trap 'rm -rf -- "$work"' EXIT
unset DISPLAY WAYLAND_DISPLAY WAYLAND_SOCKET DBUS_SESSION_BUS_ADDRESS
export HOME="$work" XDG_RUNTIME_DIR="$work/run" XDG_CONFIG_HOME="$work/config"
export XDG_DATA_HOME="$work/data" XDG_CACHE_HOME="$work/cache" XDG_STATE_HOME="$work/state"
export GSETTINGS_BACKEND=keyfile GIO_USE_VFS=local GIO_USE_VOLUME_MONITOR=unix
# Shell needs a bus for system calls too. Direct those calls to the test bus.
export DBUS_SYSTEM_BUS_ADDRESS="unix:path=$XDG_RUNTIME_DIR/bus"
extensions="$XDG_DATA_HOME/gnome-shell/extensions"
mkdir -p "$XDG_RUNTIME_DIR" "$XDG_CONFIG_HOME/glib-2.0/settings" "$extensions" "$work/services"
ln -s "$PWD/dist" "$extensions/$EDGAR_UUID"

# The test extension: the test file as extension.js, next to the shared helpers.
mkdir "$extensions/$TEST_UUID"
cp "$tests/$name.js" "$extensions/$TEST_UUID/extension.js"
cp "$tests/lib.js" "$extensions/$TEST_UUID/"
printf '{"name":"Edgar test","description":"%s","uuid":"%s","shell-version":["51"]}\n' \
    "$name" "$TEST_UUID" > "$extensions/$TEST_UUID/metadata.json"

# Use a solid background so the test does not need an external image loader.
cat > "$XDG_CONFIG_HOME/glib-2.0/settings/keyfile" <<EOF
[org/gnome/shell]
enabled-extensions=['$EDGAR_UUID']
disable-user-extensions=false
welcome-dialog-last-shown-version='999'

[org/gnome/desktop/background]
picture-options='none'
EOF

# Only let the private bus start the service that gnome-extensions needs.
ln -s /usr/share/dbus-1/services/org.gnome.Shell.Extensions.service "$work/services/"
cat > "$work/bus.conf" <<'EOF'
<busconfig>
  <type>session</type>
  <listen>unix:runtime=yes</listen>
  <auth>EXTERNAL</auth>
  <servicedir>services</servicedir>
  <policy context="default">
    <allow send_destination="*"/>
    <allow receive_sender="*"/>
    <allow own="*"/>
  </policy>
</busconfig>
EOF

monitors="--virtual-monitor 1280x800"
layout=true
if [[ -n "$scale" ]]; then
    monitors+=" --virtual-monitor 2560x1600"
    layout="gdctl set --logical-monitor --primary --monitor Meta-0 --scale 1 --logical-monitor --monitor Meta-1 --scale $scale --$where Meta-0"
fi
export monitors layout

echo "Test $name${scale:+ at scale $scale ($where)}. Logs: $logs/shell.log and $logs/bus.log"
: > "$logs/shell.log"
timeout -k 5s 150s dbus-run-session --config-file="$work/bus.conf" -- \
    bash -euo pipefail 2>"$logs/bus.log" <<'SESSION'
if [[ ${DBUS_SESSION_BUS_ADDRESS%%,*} != "$DBUS_SYSTEM_BUS_ADDRESS" ]]; then
    echo "Expected a private session bus in $XDG_RUNTIME_DIR." >&2
    exit 1
fi
# shellcheck disable=SC2086 # $monitors holds several arguments.
gnome-shell --headless --wayland --no-x11 $monitors >.dev/headless/shell.log 2>&1 &
shell_pid=$!
trap 'kill "$shell_pid" 2>/dev/null || true; wait "$shell_pid" || true' EXIT

# The bus name can appear before the extension finishes loading.
wait_for_state() {
    local uuid=$1 expected=$2 info i
    for ((i = 0; i < 80; i++)); do
        kill -0 "$shell_pid" || return 1
        info=$(LC_ALL=C gnome-extensions info "$uuid" || true)
        if [[ "$info" == *"State: $expected"* ]]; then
            echo "$uuid: $expected"
            return
        fi
        [[ "$info" == *"State: ERROR"* ]] && break
        sleep 0.1
    done
    echo "Expected $uuid to be $expected. Last response: $info"
    return 1
}

gdbus wait --session --timeout=10 org.gnome.Shell
wait_for_state "$EDGAR_UUID" ACTIVE
eval "$layout" >&2
sleep 1
gnome-extensions enable "$TEST_UUID"

# Follow the test until PASS or FAIL. A test that logs DISABLE EDGAR gets Edgar disabled.
log() { grep -F "[TEST] $1" .dev/headless/shell.log >/dev/null; }
disabled=false
for ((i = 0; i < 1200; i++)); do
    kill -0 "$shell_pid" || { echo "GNOME Shell stopped."; exit 1; }
    if log FAIL; then
        grep -F -A8 '[TEST] FAIL' .dev/headless/shell.log | cut -c1-240
        exit 1
    fi
    if ! $disabled && log 'DISABLE EDGAR'; then
        gnome-extensions disable "$EDGAR_UUID"
        disabled=true
    fi
    log PASS && break
    sleep 0.1
done
log PASS || { echo "No PASS within 120 s."; exit 1; }
# Errors that Edgar catches and logs, and uncaught JavaScript errors, fail the test too.
if grep -E 'JS ERROR|\[Edgar\] Could not' .dev/headless/shell.log; then exit 1; fi
echo "$TEST_UUID: PASS"

# Edgar must turn off and on again cleanly after the test.
gnome-extensions disable "$TEST_UUID"
gnome-extensions disable "$EDGAR_UUID"
wait_for_state "$EDGAR_UUID" INACTIVE
gnome-extensions enable "$EDGAR_UUID"
wait_for_state "$EDGAR_UUID" ACTIVE
SESSION
