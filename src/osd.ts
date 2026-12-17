import Clutter from 'gi://Clutter'
import GLib from 'gi://GLib'
import St from 'gi://St'

import type { Rect } from './geometry.js'

// Same timing as GNOME Shell's own OSD (osdWindow.js).
const VISIBLE_MS = 1500
const FADE_MS = 100

/**
 * A short message in the middle of a monitor, styled like GNOME Shell's volume and brightness OSD.
 * It is a child of the overlay, so the strip captures never see it.
 */
export function addOsd(overlay: St.Widget) {
  // The bin covers one monitor and centers the box. The theme's bottom margin would move it up.
  const bin = new St.Bin({ visible: false })
  const box = new St.BoxLayout({
    style_class: 'osd-window',
    style: 'margin: 0; spacing: 6px;',
    x_align: Clutter.ActorAlign.CENTER,
    y_align: Clutter.ActorAlign.CENTER,
  })
  // The theme adds a margin after every label in an OSD.
  const title = new St.Label({
    style: 'margin: 0; font-weight: normal; color: rgba(255, 255, 255, 0.7);',
  })
  const value = new St.Label({ style: 'margin: 0;' })
  box.add_child(title)
  box.add_child(value)
  bin.set_child(box)
  overlay.add_child(bin)

  let hideId = 0
  function cancelHide(): void {
    if (hideId) GLib.source_remove(hideId)
    hideId = 0
  }
  overlay.connect('destroy', cancelHide)

  return function show(monitor: Rect, titleText: string, valueText: string): void {
    title.text = titleText
    value.text = valueText
    bin.remove_all_transitions()
    bin.opacity = 255
    bin.set_position(monitor.x, monitor.y)
    bin.set_size(monitor.width, monitor.height)
    bin.show()
    cancelHide()
    hideId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, VISIBLE_MS, () => {
      hideId = 0
      bin.ease({
        opacity: 0,
        duration: FADE_MS,
        mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        onComplete: () => bin.hide(),
      })
      return GLib.SOURCE_REMOVE
    })
  }
}
