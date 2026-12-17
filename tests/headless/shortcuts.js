// While Edgar is open, the Shell's screenshot keys work and capture Edgar's lines, but shortcuts that
// open panel menus stay blocked. Run with one monitor.

import GdkPixbuf from 'gi://GdkPixbuf'
import Gio from 'gi://Gio'
import GLib from 'gi://GLib'
import Shell from 'gi://Shell'
import * as Main from 'resource:///org/gnome/shell/ui/main.js'

import { createInput, defineTest, delay, hideOverview, KEY, log, overlays, until } from './lib.js'

const POINTER = { x: 640, y: 600 }

function screenshots() {
  const pictures = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_PICTURES)
  const folder = GLib.build_filenamev([pictures || GLib.get_home_dir(), 'Screenshots'])
  if (!GLib.file_test(folder, GLib.FileTest.IS_DIR)) return []
  const children = Gio.File.new_for_path(folder).enumerate_children('standard::name', 0, null)
  const names = []
  for (let info = children.next_file(null); info; info = children.next_file(null))
    if (info.get_name().endsWith('.png'))
      names.push(GLib.build_filenamev([folder, info.get_name()]))
  return names
}

// Edgar's line red is (255, 64, 92); the background is blue.
const isRed = ([r, g, b]) => r > 200 && g < 110 && b < 130

function pixel(image, x, y) {
  const bytes = image.get_pixels()
  const at = y * image.get_rowstride() + x * image.get_n_channels()
  return [bytes[at], bytes[at + 1], bytes[at + 2]]
}

export default defineTest(async () => {
  const { move, press, hotkey } = createInput()
  const { quickSettings, dateMenu } = Main.panel.statusArea
  // The first move of a new virtual pointer can get lost. Move again after the Overview closes.
  move(POINTER.x, POINTER.y)
  await delay(150)
  await hideOverview()
  move(POINTER.x, POINTER.y)
  await delay(150)
  const baseline = Main.modalCount

  function edgarOpen() {
    if (overlays().length !== 1) return `${overlays().length} overlays`
    if (Main.modalCount !== baseline + 1) return `modal count ${Main.modalCount}`
    if (Main.actionMode !== Shell.ActionMode.SYSTEM_MODAL) return `action mode ${Main.actionMode}`
    if (global.stage.get_key_focus() !== overlays()[0]) return 'overlay not focused'
    return null
  }

  await hotkey()
  await until('open', edgarOpen)

  await press(KEY.super, KEY.s)
  await press(KEY.super, KEY.v)
  await until('menu shortcuts stay blocked', () =>
    quickSettings.menu.isOpen || dateMenu.menu.isOpen ? 'a panel menu opened' : edgarOpen()
  )

  await press(KEY.print)
  await until('Print opens the screenshot tool', () =>
    Main.screenshotUI.visible && overlays().length === 1 ? null : 'not open'
  )
  await press(KEY.esc)
  await until('Escape returns to Edgar', () =>
    Main.screenshotUI.visible ? 'screenshot tool still open' : edgarOpen()
  )

  const before = screenshots()
  await press(KEY.shift, KEY.print)
  let saved = []
  await until(
    'Shift+Print saves the screen',
    () => {
      saved = screenshots().filter((name) => !before.includes(name))
      return saved.length === 1 ? null : `${saved.length} new screenshots`
    },
    200
  )
  await until('Edgar stays open', edgarOpen)
  const image = GdkPixbuf.Pixbuf.new_from_file(saved[0])
  const line = [-1, 0, 1].map((dx) => pixel(image, POINTER.x + dx, 400))
  log('screenshot', image.get_width(), image.get_height(), JSON.stringify(line))
  if (!line.some(isRed)) throw Error('the screenshot does not show the vertical line')
  if (isRed(pixel(image, 300, 400))) throw Error('the screenshot is red away from the line')

  await press(KEY.esc)
  await until('Escape closes Edgar', () =>
    overlays().length || Main.modalCount !== baseline || Main.actionMode !== Shell.ActionMode.NORMAL
      ? 'not closed'
      : null
  )
})
