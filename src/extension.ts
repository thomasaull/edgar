import type Gio from 'gi://Gio'
import Meta from 'gi://Meta'
import Shell from 'gi://Shell'
import type St from 'gi://St'

import * as Main from 'resource:///org/gnome/shell/ui/main.js'
import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js'

import { openOverlay } from './overlay.js'

const TOGGLE_KEYBINDING = 'toggle-measure'

export default class EdgarExtension extends Extension {
  private settings: Gio.Settings | null = null
  private overlay: St.Widget | null = null

  override enable(): void {
    this.settings = this.getSettings()
    const toggleAction = Main.wm.addKeybinding(
      TOGGLE_KEYBINDING,
      this.settings,
      Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
      // POPUP keeps the shortcut working while a panel menu, such as the calendar, is open.
      Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW | Shell.ActionMode.POPUP,
      () => this.toggleOverlay(toggleAction)
    )
  }

  override disable(): void {
    Main.wm.removeKeybinding(TOGGLE_KEYBINDING)
    this.settings = null
    this.overlay?.disconnectObject(this)
    this.overlay?.destroy()
    this.overlay = null
  }

  private toggleOverlay(toggleAction: number): void {
    if (this.overlay) {
      this.overlay.destroy()
      return
    }
    if (!this.settings) return

    this.overlay = openOverlay(toggleAction, this.settings)
    this.overlay?.connectObject(
      'destroy',
      () => {
        this.overlay = null
      },
      this
    )
  }
}
