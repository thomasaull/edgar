// The shortcut opens and closes the overlay, Escape closes it, and disabling Edgar while the overlay
// is open restores the desktop: no overlay, no modal grab, focus and action mode as before.
// Run with one monitor.

import * as Main from 'resource:///org/gnome/shell/ui/main.js'
import Clutter from 'gi://Clutter'

import { createInput, defineTest, delay, KEY, log, overlays, until } from './lib.js'

export default defineTest(async () => {
  const { key, press, hotkey } = createInput()
  const baseline = Main.modalCount
  const focus = global.stage.get_key_focus()
  const mode = Main.actionMode

  function problem(open) {
    const [overlay] = overlays()
    const monitor = Main.layoutManager.currentMonitor
    if (overlays().length !== Number(open)) return `${overlays().length} overlays`
    if (Main.modalCount !== baseline + Number(open)) return `modal count ${Main.modalCount}`
    if (open) {
      if (!overlay.mapped || global.stage.get_key_focus() !== overlay) return 'overlay not focused'
      if (['x', 'y', 'width', 'height'].some((k) => overlay[k] !== monitor[k]))
        return 'overlay does not cover the monitor'
    } else if (global.stage.get_key_focus() !== focus || Main.actionMode !== mode) {
      return 'focus or action mode not restored'
    }
    return null
  }
  const expect = (name, open) => until(name, () => problem(open))

  await expect('before', false)
  // A held shortcut repeats. The repeats must not close the overlay again.
  for (const code of [KEY.super, KEY.shift, KEY.f]) key(code, Clutter.KeyState.PRESSED)
  await delay(1050)
  for (const code of [KEY.f, KEY.shift, KEY.super]) key(code, Clutter.KeyState.RELEASED)
  await delay(180)
  await expect('shortcut held', true)
  await press(KEY.a)
  await expect('an unrelated key keeps it open', true)
  await press(KEY.esc)
  await expect('Escape closes it', false)
  await hotkey()
  await expect('reopen', true)
  await hotkey()
  await expect('the shortcut closes it', false)
  await hotkey()
  await expect('open before disable', true)
  log('DISABLE EDGAR')
  await until('disable closes it', () => problem(false), 120)
})
