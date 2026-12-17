// The shortcut works while a panel menu is open, and closing Edgar leaves the menu open.
// Run with one monitor.

import Shell from 'gi://Shell'
import * as Main from 'resource:///org/gnome/shell/ui/main.js'

import { createInput, defineTest, delay, hideOverview, KEY, log, overlays } from './lib.js'

export default defineTest(async () => {
  const { move, press, hotkey } = createInput()
  // A virtual pointer starts at the hot corner, which would open the Overview and close the menu.
  move(640, 600)
  await delay(150)
  await hideOverview()
  const menus = {
    calendar: Main.panel.statusArea.dateMenu.menu,
    quickSettings: Main.panel.statusArea.quickSettings.menu,
  }
  for (const [name, menu] of Object.entries(menus)) {
    const baseline = Main.modalCount
    const state = () =>
      JSON.stringify({
        menu: menu.isOpen,
        mode: Main.actionMode,
        modal: Main.modalCount,
        overlays: overlays().length,
      })
    menu.open()
    await delay(300)
    // Measure inside the menu, as a user would. After a grab ends, the Shell switches to the menu
    // under the pointer, so a pointer elsewhere could open another panel menu.
    const [x, y] = menu.box.get_transformed_position()
    const [width, height] = menu.box.get_transformed_size()
    move(x + width / 2, y + height / 2)
    await delay(150)
    log(name, 'open', state())
    if (!menu.isOpen || Main.actionMode !== Shell.ActionMode.POPUP)
      throw Error(`${name} did not open as a popup`)
    const popupModal = Main.modalCount

    await hotkey()
    log(name, 'shortcut', state())
    if (overlays().length !== 1 || Main.modalCount !== popupModal + 1)
      throw Error(`shortcut ignored over ${name}`)
    await hotkey()
    log(name, 'shortcut again', state())
    if (overlays().length || !menu.isOpen || Main.actionMode !== Shell.ActionMode.POPUP)
      throw Error(`the shortcut did not restore ${name}`)
    await hotkey()
    await press(KEY.esc)
    log(name, 'Escape', state())
    if (overlays().length || !menu.isOpen || Main.modalCount !== popupModal)
      throw Error(`Escape did not restore ${name}`)

    menu.close()
    await delay(300)
    log(name, 'closed', state())
    if (menu.isOpen || Main.modalCount !== baseline || Main.actionMode === Shell.ActionMode.POPUP)
      throw Error(`${name} did not close`)
  }
})
