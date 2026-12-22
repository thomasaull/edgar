# Headless tests

Each test runs in its own GNOME Shell with `--headless`, a private D-Bus session, a temporary home folder and temporary settings. Edgar never gets installed in the desktop session. The tests need `dbus-run-session` from the `dbus-daemon` package.

```bash
just headless                 # all tests at several scales, about 2 minutes
just headless tools 1.25      # one test, second monitor at 125 %
just headless monitors 2 below
```

| Test           | Monitors   | Checks                                                                              |
| -------------- | ---------- | ----------------------------------------------------------------------------------- |
| `lifecycle.js` | one        | Shortcut, Escape, held shortcut, and `disable()` while open restore the desktop.    |
| `capture.js`   | one        | Strip capture and scan, 100 captures in a row with timings, line colors.            |
| `popup.js`     | one        | The shortcut works over the calendar and Quick Settings menus.                      |
| `shortcuts.js` | one        | Print and Shift+Print work over Edgar and show its lines; menu shortcuts do not.    |
| `monitors.js`  | two, scale | Guides on each monitor, physical pixel steps, a hairline, monitor edges.            |
| `tools.js`     | two, scale | Tolerance keys and OSD, Shift, boxes, locking, empty boxes, Enter, exit while busy. |

`run.sh` builds a test extension from the test file and `lib.js`, starts the Shell, enables the test and waits for `[TEST] PASS` or `[TEST] FAIL` in the log. A JavaScript error or an `[Edgar] Could not …` message fails the test too. Afterwards Edgar must turn off and on again. The logs are in `.dev/headless/shell.log` and `.dev/headless/bus.log`. GNOME logs errors about missing services, such as the calendar server and logind. Ignore them.

Set `EDGAR_TEST_SHOTS` to a folder to save screenshots from `tools.js`. Set `EDGAR_TEST_STAGES` to run only some of its stages, for example `boxes,refit`.

## Things that tripped up the tests

- **Overview.** The Shell starts in the Overview, and the first pointer move can open it again. Call `hideOverview()` first.
- **Hot corner.** A virtual pointer starts at (0, 0). When a grab ends there, the hot corner opens the Overview and closes menus. Move the pointer away first.
- **Panel menus.** When a grab ends, the Shell switches to the panel menu under the pointer. Keep the pointer inside the open menu (`menu.box`, not `menu.actor`, which is larger).
- **Buttons.** Virtual pointers take Clutter button numbers (1 = primary), not evdev codes. Keys are evdev codes (`KEY` in `lib.js`).
- **Animations.** Software rendering turns animations off. Set `global.force_animations = true` to test them.
- **Disabling Edgar.** The extension manager disables and enables every extension enabled after Edgar, this test too. `defineTest` runs the test only once. To disable Edgar in the middle of a test, log `DISABLE EDGAR` (run.sh does it) or call `edgar().disable()`.
- **Fractional scales.** Expected positions must go through the physical pixel grid: `floor(offset × scale)`. Monitor sizes differ per scale, so compute them from the monitor.
