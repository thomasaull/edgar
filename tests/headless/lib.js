// Helpers for the headless tests. run.sh installs a test file as extension.js, next to this file,
// in a test extension. The test drives Edgar with virtual input devices inside a private GNOME Shell.

import Clutter from 'gi://Clutter'
import Gio from 'gi://Gio'
import GLib from 'gi://GLib'
import Shell from 'gi://Shell'
import * as Main from 'resource:///org/gnome/shell/ui/main.js'
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js'

export const UUID = 'edgar@thomasaull.de'

// Linux evdev key codes, which the virtual keyboard takes.
export const KEY = {
  esc: 1,
  minus: 12,
  equal: 13,
  backspace: 14,
  t: 20,
  enter: 28,
  ctrl: 29,
  a: 30,
  s: 31,
  f: 33,
  shift: 42,
  v: 47,
  kpplus: 78,
  kpenter: 96,
  print: 99,
  super: 125,
}

export function delay(ms) {
  return new Promise((resolve) =>
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
      resolve()
      return GLib.SOURCE_REMOVE
    })
  )
}

/** run.sh reads lines with this prefix: PASS, FAIL and requests such as DISABLE EDGAR. */
export function log(...args) {
  console.log('[TEST]', ...args)
}

/** A test extension. It waits for the Shell to settle, then runs `run` once. */
export function defineTest(run) {
  return class Test extends Extension {
    enable() {
      // Disabling Edgar makes the Shell disable and enable this extension too. Run only once.
      if (globalThis.edgarTestStarted) return
      globalThis.edgarTestStarted = true
      delay(1300)
        .then(run)
        .then(
          () => log('PASS'),
          (error) => console.error('[TEST] FAIL', error)
        )
    }

    disable() {}
  }
}

const time = () => GLib.get_monotonic_time()

export function createInput() {
  const seat = global.stage.context.get_backend().get_default_seat()
  const pointer = seat.create_virtual_device(Clutter.InputDeviceType.POINTER_DEVICE)
  const keyboard = seat.create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE)
  const key = (code, state) => keyboard.notify_key(time(), code, state)

  async function press(...codes) {
    for (const code of codes) key(code, Clutter.KeyState.PRESSED)
    await delay(80)
    for (const code of codes.toReversed()) key(code, Clutter.KeyState.RELEASED)
    await delay(250)
  }

  return {
    key,
    press,
    hotkey: () => press(KEY.super, KEY.shift, KEY.f),
    move: (x, y) => pointer.notify_absolute_motion(time(), x, y),
    // Virtual pointers take Clutter button numbers, not evdev codes.
    button: (state, button = Clutter.BUTTON_PRIMARY) =>
      pointer.notify_button(time(), button, state),
  }
}

/** The first pointer move can open the Overview. Close it before the test starts. */
export async function hideOverview() {
  for (let i = 0; i < 30 && (Main.overview.visible || Main.overview.animationInProgress); i++) {
    Main.overview.hide()
    await delay(200)
  }
  if (Main.overview.visible) throw Error('the Overview stays open')
}

export function edgar() {
  return Main.extensionManager.lookup(UUID).stateObj
}

export function overlays() {
  return Main.layoutManager.uiGroup.get_children().filter((actor) => actor.name === 'edgar-overlay')
}

/** The crosshair: its container, the horizontal and vertical lines, and the label. */
export function guides(overlay) {
  const container = overlay.get_children().find((child) => child.name === 'edgar-guides')
  const named = (name) => container.get_children().find((child) => child.name === name)
  return [container, named('edgar-across'), named('edgar-down'), named('edgar-label')]
}

/** The end caps: two on the horizontal line, then two on the vertical line. */
export function caps(overlay) {
  const container = overlay.get_children().find((child) => child.name === 'edgar-guides')
  return container.get_children().filter((child) => child.name === 'edgar-cap')
}

/** Poll `problem` until it returns null. Fail with its last message otherwise. */
export async function until(name, problem, tries = 60) {
  const start = GLib.get_monotonic_time()
  let error = problem()
  for (let i = 0; i < tries && error; i++) {
    await delay(25)
    error = problem()
  }
  log(name, error ?? 'ok', 'ms', ((GLib.get_monotonic_time() - start) / 1000).toFixed(0))
  if (error) throw Error(`${name}: ${error}`)
}

/** Save a part of the screen to $EDGAR_TEST_SHOTS/<name>.png, if that variable is set. */
export async function shot(name, x, y, width, height) {
  const folder = GLib.getenv('EDGAR_TEST_SHOTS')
  if (!folder) return
  const file = Gio.File.new_for_path(`${folder}/${name}.png`)
  const stream = file.replace(null, false, Gio.FileCreateFlags.NONE, null)
  const screenshot = new Shell.Screenshot()
  await new Promise((resolve, reject) =>
    screenshot.screenshot_area(x, y, width, height, stream, (_, result) => {
      try {
        screenshot.screenshot_area_finish(result)
        resolve()
      } catch (error) {
        reject(error)
      }
    })
  )
  stream.close(null)
}
