// Strip capture and edge scan on one monitor at scale 1: the guides match a box, 100 captures in a
// row are all correct (with timings in the log), the guides follow a resized box, and the auto
// contrast switches the lines to black on a red box and back. Run with one monitor.

import St from 'gi://St'
import GLib from 'gi://GLib'
import * as Main from 'resource:///org/gnome/shell/ui/main.js'

import {
  createInput,
  defineTest,
  delay,
  edgar,
  guides,
  hideOverview,
  KEY,
  log,
  until,
} from './lib.js'

function stats(values) {
  values.sort((a, b) => a - b)
  const mean = values.reduce((a, b) => a + b) / values.length
  return JSON.stringify({ mean, median: (values[49] + values[50]) / 2, p95: values[94] })
}

export default defineTest(async () => {
  const { move, press, hotkey } = createInput()
  const { captureStrips } = await import('../edgar@thomasaull.de/capture.js')
  const { scanStrip } = await import('../edgar@thomasaull.de/edges.js')
  edgar().settings.set_string('tolerance', 'low')
  move(506, 402)
  await delay(150)
  await hideOverview()
  move(307, 419)
  await delay(150)

  const layer = new St.Widget({ width: 1280, height: 800, style: 'background-color: #223344;' })
  const box = new St.Widget({
    x: 200,
    y: 300,
    width: 430,
    height: 190,
    style: 'background-color: #f0eee0;',
  })
  layer.add_child(box)
  Main.layoutManager.uiGroup.add_child(layer)
  await delay(200)
  const base = Main.modalCount
  await hotkey()
  const overlay = global.stage.get_key_focus()
  if (overlay?.name !== 'edgar-overlay') throw Error('overlay did not open')
  const [lines] = guides(overlay).slice(1)

  function expectGuides(name, l, t, w, h) {
    return until(name, () => {
      const [container, across, down, label] = guides(overlay)
      const [x, y] = global.get_pointer()
      if (!container.mapped) return 'guides hidden'
      if (label.text !== `${w} × ${h}`) return `label ${label.text}`
      if (across.x !== l || across.y !== y || across.width !== w) return 'wrong horizontal line'
      if (down.x !== x || down.y !== t || down.height !== h) return 'wrong vertical line'
      const outside =
        label.x < 0 ||
        label.x + label.width > overlay.width ||
        label.y < 0 ||
        label.y + label.height > overlay.height
      return outside ? 'label outside the monitor' : null
    })
  }

  await expectGuides('box', 200, 300, 430, 190)
  move(450, 375)
  await expectGuides('box after a move', 200, 300, 430, 190)

  const times = []
  const total = []
  for (let i = 0; i < 100; i++) {
    const column = 200 + i * 4
    const row = 300 + i
    const start = GLib.get_monotonic_time()
    const [across, down] = await captureStrips(overlay, Main.layoutManager.monitors[0], column, row)
    times.push((GLib.get_monotonic_time() - start) / 1000)
    const h = scanStrip(across, column)
    const v = scanStrip(down, row)
    total.push((GLib.get_monotonic_time() - start) / 1000)
    const wrong = h.start !== 200 || v.start !== 300 || h.length !== 430 || v.length !== 190
    if (across.length !== 5120 || down.length !== 3200 || wrong)
      throw Error(`wrong strip ${i}: ${JSON.stringify([h, v])}`)
  }
  log('ms per strip pair', stats(times))
  log('ms including scan', stats(total))

  box.width = 170
  box.height = 70
  await delay(100)
  move(215, 318)
  await expectGuides('resized box', 200, 300, 170, 70)
  if (!lines.style?.includes('rgb(255, 64, 92)') || overlay.style)
    throw Error('expected red lines and no tint')

  box.style = 'background-color: #ff0000;'
  await delay(50)
  move(216, 319)
  await until('black lines on red', () =>
    lines.style?.includes('rgb(0, 0, 0)') ? null : lines.style
  )
  box.style = 'background-color: #f0eee0;'
  for (let i = 0; i < 200; i++) move(i * 5, i * 3)
  move(1279, 799)
  await expectGuides('background after fast moves', 0, 0, 1280, 800)
  await until('red lines again', () =>
    lines.style?.includes('rgb(255, 64, 92)') ? null : lines.style
  )

  await press(KEY.esc)
  if (Main.modalCount !== base) throw Error('modal leak')
  layer.destroy()
})
