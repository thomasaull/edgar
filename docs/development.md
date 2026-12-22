# Development

You need:

- `just`, Node.js 24 or newer, `pnpm`, `git` and `jq`.
- `glib-compile-schemas` (from `glib2`) and `gnome-extensions` (from `gnome-shell`), both part of a GNOME desktop.
- For `just dev` and `just headless`: the host packages `mutter-devkit` and `dbus-daemon`. On Fedora Silverblue, install them with `rpm-ostree install mutter-devkit dbus-daemon` and restart.

```bash
just deps      # install the npm packages
just verify    # type-check, lint, check formatting, run the unit tests
just headless  # run the GNOME Shell tests in a private headless Shell, about 2 minutes
just dev       # open a nested GNOME Shell with Edgar in a window
```

`just --list` shows all commands. How Edgar works: [`architecture.md`](architecture.md). Why: [`adr/`](adr/). The GNOME Shell tests: [`tests/headless/README.md`](../tests/headless/README.md).

## Install from source

```bash
just install                                  # build Edgar and copy it into ~/.local/share/gnome-shell/extensions
gnome-extensions enable edgar@thomasaull.de   # once, after you log out and back in
```

GNOME Shell loads extensions only when it starts, so log out and back in after each install. The installed copy stays as it is until you run `just install` again. Later builds and tests do not change it. `gnome-extensions info edgar@thomasaull.de` shows the installed version and commit, for example `1.0.0 52b1ca2`; "dirty" means it had uncommitted changes. `just uninstall` turns Edgar off and removes it.

## Nested Shell

Do not test Edgar in your real session. A crash or a stuck input grab can take the desktop down. `just dev` starts a separate GNOME Shell in a window, with its own D-Bus session and its own settings. It loads Edgar straight from `dist/` and leaves an installed Edgar alone. Its log goes to the terminal; `just dev-debug` adds `SHELL_DEBUG=all`.

In the nested Shell, Super+Shift+Ctrl+F opens Edgar. An installed Edgar on your desktop catches Super+Shift+F before the devkit window sees it. To use another key, set `EDGAR_DEV_HOTKEY`, for example `EDGAR_DEV_HOTKEY='<Super><Shift>d' just dev`.

`just dev-timings` logs each measurement. Move the pointer quickly, pause and move it again. `wait` is the time from the latest pointer event to the capture. `measure` covers the capture, the scan and the update of the crosshair, but not the time until the frame is on screen.

## Several monitors and scales

1. Run `just dev-multi`. The devkit window shows two monitors. After a few seconds, the second one changes to 1440×810 at 150 %.
2. Open Settings → Displays in the nested Shell and check the scale of the second display.
3. Open the same app on both monitors and measure the same button on each. The values should be equal, or 1 px apart at fractional scales.

For another scale, give the scale and a mode that supports it: `just dev-multi 1.25 1280x800`. To change the scale while the nested Shell runs, use `just dev-scale` with the same arguments in a second terminal.

The devkit offers scales 1.25, 1.33, 1.5 and 1.67 at some of its modes, but no scale 2. `just headless` tests scale 2. If Mutter rejects a pair, `just dev-scale` prints the supported modes and scales.

By default the devkit resizes its monitors to its window and uses the host's scale. Each resize resets the scale. Its menu has a switch, **Emulate Monitor Modes**, that gives the monitors fixed modes instead. [`scripts/dev-scale.sh`](../scripts/dev-scale.sh) turns that switch on over D-Bus, waits for the devkit to recreate the monitors, then sets the mode and scale with `gdctl`. If the script cannot find the devkit, turn the switch on in the devkit menu and run `just dev-scale`.

In the devkit, the cursor can be one pixel off from the lines. See "Pixels and scaling" in [`architecture.md`](architecture.md).

## Changesets

Each change that users notice gets a changeset: a small file in [`.changeset/`](../.changeset/) with the version bump and a line for the changelog. Commit it with the change. Refactorings, tests and docs need none.

```bash
pnpm changeset                                    # asks for the bump and the text
pnpm changeset --minor edgar -m 'Add a grid'      # the same without questions
pnpm changeset status                             # show the changesets since the last release
```

Use `patch` for fixes, `minor` for new features and `major` for changes that break how people use Edgar.

## Release

`version` in [`package.json`](../package.json) is the only place that holds Edgar's version. The release zip and the Git tag take it from there.

1. Test the current `main`: run `just headless`, then `just install`, log out and back in, and try it.
2. Run `just release`. It shows the new version and its changes, and asks before it changes anything.

After a yes, [`scripts/release.sh`](../scripts/release.sh) does the rest:

- It runs `just verify`.
- `pnpm changeset version` sets the new version and moves the changesets into `CHANGELOG.md`. The script commits that as "🔖 Release <version>".
- `just pack` makes a clean build and writes `build/edgar@thomasaull.de.shell-extension.zip`, with the version as `version-name` in its `metadata.json`.
- It pushes `main` and creates the GitHub release: the tag `v<version>`, the zip, and the changelog entry as notes.

If a step fails after the commit, for example the push, run `just release` again. It continues with the same version. Issue #3 tracks releases from CI.

The same zip goes to [extensions.gnome.org](https://extensions.gnome.org/upload/).
