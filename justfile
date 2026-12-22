uuid := "edgar@thomasaull.de"
extensions_dir := env_var("HOME") / ".local/share/gnome-shell/extensions"
installed := extensions_dir / uuid
dist := justfile_directory() / "dist"

# List recipes
default:
    @just --list

# Install npm dependencies
deps:
    pnpm install

# Type-check src/, tests included, without writing files
check:
    pnpm exec tsc

# Lint with Oxlint, including type-aware rules
lint:
    pnpm exec oxlint

# Lint and apply safe fixes
lint-fix:
    pnpm exec oxlint --fix

# Format all files with Oxfmt
format:
    pnpm exec oxfmt

# Check formatting without changing files
format-check:
    pnpm exec oxfmt --check

# Run the unit tests once
test:
    pnpm exec vitest run

# Run the unit tests on every change
test-watch:
    pnpm exec vitest

# Type-check, lint, check formatting and test (run before committing)
verify: check lint format-check test

# Build the extension into dist/ (compiled JS, metadata.json, compiled schemas)
build:
    pnpm exec tsc -p tsconfig.build.json
    cp metadata.json dist/
    rm -rf dist/schemas
    cp -r schemas dist/
    glib-compile-schemas --strict dist/schemas

# Rebuild on every change in src/ (needs a nested Shell restart to take effect)
watch:
    pnpm exec tsc -p tsconfig.build.json --watch

# Copy a fresh build into the user's extensions folder; later builds do not change it
install: build
    #!/usr/bin/env bash
    set -euo pipefail
    # The version from package.json and the commit, for example "1.0.0 52b1ca2".
    version="$(jq -r .version package.json) $(git rev-parse --short HEAD)"
    if [[ -n "$(git status --porcelain)" ]]; then
        version="$version dirty"
        echo "Warning: the working tree has uncommitted changes. They are part of this install." >&2
    fi
    mkdir -p "{{extensions_dir}}"
    # Copy into a new folder first, then swap, so the Shell never sees a half-copied extension.
    new="{{installed}}.new"
    rm -rf "$new" "{{installed}}.old"
    cp -rL "{{dist}}" "$new"
    jq --arg version "$version" '{"version-name": $version} + .' "{{dist}}/metadata.json" > "$new/metadata.json"
    if [[ -L "{{installed}}" ]]; then
        rm "{{installed}}"
    elif [[ -e "{{installed}}" ]]; then
        mv "{{installed}}" "{{installed}}.old"
    fi
    mv "$new" "{{installed}}"
    rm -rf "{{installed}}.old"
    echo "Installed Edgar $version in {{installed}}"
    echo "Log out and back in to load it."

# Build the release zip from a clean build: build/<uuid>.shell-extension.zip, versioned from package.json
pack: clean build
    #!/usr/bin/env bash
    set -euo pipefail
    version=$(jq -r .version package.json)
    # extensions.gnome.org accepts version names of 1 to 16 letters, digits, spaces and periods.
    if [[ ! "$version" =~ ^[A-Za-z0-9.\ ]{1,16}$ ]]; then
        echo "Invalid version '$version' in package.json: use 1 to 16 letters, digits, spaces and periods." >&2
        exit 1
    fi
    if [[ -n "$(git status --porcelain)" ]]; then
        echo "Warning: the working tree has uncommitted changes. They are part of this zip." >&2
    fi
    jq --arg version "$version" '{"version-name": $version} + .' dist/metadata.json > dist/metadata.json.new
    mv dist/metadata.json.new dist/metadata.json
    # gnome-extensions pack crashes if the output folder is missing.
    mkdir -p build
    cd dist
    extra=()
    for file in *.js; do
        [[ $file == extension.js ]] || extra+=(--extra-source="$file")
    done
    # gnome-extensions install and extensions.gnome.org compile the schema; the zip holds only its XML.
    gnome-extensions pack . --force --out-dir=../build "${extra[@]}" \
        --schema=schemas/org.gnome.shell.extensions.edgar.gschema.xml
    echo "Packed build/{{uuid}}.shell-extension.zip (version $version)"

# Set the version from the changesets, commit, push and create the GitHub release (asks first; test before)
release:
    scripts/release.sh

# Disable the extension in the real session and remove the installed copy
uninstall:
    #!/usr/bin/env bash
    set -euo pipefail
    gnome-extensions disable "{{uuid}}" 2>/dev/null || true
    if [[ -L "{{installed}}" || -e "{{installed}}" ]]; then
        rm -rf "{{installed}}"
        echo "Removed {{installed}}"
    fi

# Run the headless GNOME Shell tests: all of them (2–3 minutes), or one, e.g. just headless tools 1.25
headless test="all" scale="" where="right-of": build
    #!/usr/bin/env bash
    set -euo pipefail
    run() { echo; bash tests/headless/run.sh "$@"; }
    if [[ "{{test}}" != all ]]; then run "{{test}}" {{scale}} {{where}}; exit; fi
    # Single-monitor tests, then two monitors at scales that round differently.
    for test in lifecycle capture popup shortcuts; do run "$test"; done
    run monitors 2 right-of
    run monitors 1.3333333730697632 right-of
    run monitors 1.6666666269302368 below
    run tools 1.25
    run tools 2

# Start a nested GNOME Shell with the extension enabled (safe for testing)
dev:
    scripts/dev.sh

# Nested Shell with two monitors, the second at `scale` (see `gdctl show --verbose` for scales per mode)
dev-multi scale="1.5" mode="1440x810":
    EDGAR_DEVKIT_ARGS="--add-monitor" EDGAR_SCALE={{scale}} EDGAR_MODE={{mode}} scripts/dev.sh

# Change the scale and mode of the second monitor in a running `just dev-multi`
dev-scale scale="1.5" mode="1440x810":
    scripts/dev-scale.sh {{scale}} {{mode}}

# Log the wait and measurement times for each crosshair update
dev-timings:
    EDGAR_TIMINGS=1 scripts/dev.sh

# Nested Shell with SHELL_DEBUG=all
dev-debug:
    SHELL_DEBUG=all scripts/dev.sh

# Follow the log of the last nested Shell
logs:
    tail -n 200 -f .dev/shell.log

# Delete the nested Shell's dconf database (~/.config/dconf/edgar_dev)
reset-dev:
    rm -f "{{env_var("HOME")}}/.config/dconf/edgar_dev"

# Enable the extension in the real session (needs a log out/in after install on Wayland)
enable:
    gnome-extensions enable "{{uuid}}"

# Disable the extension in the real session
disable:
    gnome-extensions disable "{{uuid}}"

# Set the hotkey in the real session, e.g. just hotkey '<Super><Shift>f'
hotkey accel: build
    gsettings --schemadir dist/schemas set org.gnome.shell.extensions.edgar toggle-measure {{quote("['" + accel + "']")}}

# Remove build output
clean:
    rm -rf dist build
