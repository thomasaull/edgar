// Several monitors at different scales: the guides match a box on each monitor, follow the pointer
// one physical pixel at a time, find a hairline one physical pixel tall, and stop at the monitor's
// edges. Run with a scale, for example `tests/headless/run.sh monitors 1.3333333730697632`.

import GLib from 'gi://GLib'
import St from 'gi://St'
import * as Main from 'resource:///org/gnome/shell/ui/main.js'

import {
  createInput,
  defineTest,
  delay,
  caps as capsOf,
  edgar,
  guides as guidesOf,
  hideOverview,
  KEY,
  log,
} from './lib.js'

const near = (a, b) => Math.abs(a - b) <= 1
const same = (a, b) => Math.abs(a - b) < 1e-3
const hairlineRow = (s) => Math.floor(400 * s) + 1
const physical = (offset, s) => Math.floor(offset * s + 1e-4)

export default defineTest(async () => {
  const { move, press, hotkey } = createInput()
  const monitors = Main.layoutManager.monitors
  // The faint divider (20 per channel) is an edge only at Low.
  edgar().settings.set_string('tolerance', 'low')
  log(
    'monitors',
    JSON.stringify(monitors.map((m) => [m.x, m.y, m.width, m.height, m.geometry_scale])),
    'stage',
    global.stage.width,
    global.stage.height
  )

  // Same scene on every monitor: a box at 100, 120 (430 × 190).
  // At scale 2 and above, a faint divider half a logical pixel wide splits the box at 300.
  const layers = monitors.map((m) => {
    const layer = new St.Widget({
      x: m.x,
      y: m.y,
      width: m.width,
      height: m.height,
      style: 'background-color: #223344;',
    })
    const box = new St.Widget({
      x: 100,
      y: 120,
      width: 430,
      height: 190,
      style: 'background-color: #f0eee0;',
    })
    if (m.geometry_scale >= 2)
      box.add_child(
        new St.Widget({
          x: 200,
          y: 0,
          width: 0.5,
          height: 190,
          style: 'background-color: #dcdacc;',
        })
      )
    layer.add_child(box)
    // One physical pixel tall, at a physical row that does not start a logical row.
    const s = m.geometry_scale
    if (s > 1)
      layer.add_child(
        new St.Widget({
          x: 600,
          y: hairlineRow(s) / s,
          width: 300,
          height: 1 / s,
          style: 'background-color: #3366ff;',
        })
      )
    Main.layoutManager.uiGroup.add_child(layer)
    return layer
  })
  await delay(200)

  const base = Main.modalCount
  move(monitors[0].x + 150, monitors[0].y + 200)
  await delay(150)
  await hideOverview()
  log('before hotkey overview', Main.overview.visible, Main.modalCount)
  await hotkey()
  log('after hotkey overview', Main.overview.visible, Main.modalCount)
  const overlay = global.stage.get_key_focus()
  if (overlay?.name !== 'edgar-overlay') throw Error('overlay did not open')
  if (
    overlay.x !== 0 ||
    overlay.y !== 0 ||
    overlay.width !== global.stage.width ||
    overlay.height !== global.stage.height
  )
    throw Error('overlay does not cover the stage')

  const guides = () => guidesOf(overlay)
  // Poll until the guides match, so a slow software-rendered frame is not a failure.
  async function check(name, m, px, py, [l, t, w, h]) {
    move(m.x + px, m.y + py)
    const start = GLib.get_monotonic_time()
    function problem() {
      const [g, across, down, label] = guides()
      if (!g.visible) return 'guides hidden'
      if (label.text !== `${Math.round(w)} × ${Math.round(h)}`) return 'wrong label'
      if (
        !near(across.x - m.x, l) ||
        !near(across.width, w) ||
        !near(down.y - m.y, t) ||
        !near(down.height, h)
      )
        return 'wrong guides'
      const s = m.geometry_scale
      if (!same(across.y, m.y + physical(py, s) / s) || !same(down.x, m.x + physical(px, s) / s))
        return 'lines not at the pointer'
      // Caps cover the line ends and reach 3 px out on each side, but stay on the monitor.
      const [left, right, top, bottom] = capsOf(overlay)
      if (![left, right, top, bottom].every((cap) => cap.visible)) return 'caps hidden'
      if (
        !same(left.x, across.x) ||
        !same(right.x + right.width, across.x + across.width) ||
        !same(top.y, down.y) ||
        !same(bottom.y + bottom.height, down.y + down.height)
      )
        return 'caps not at the line ends'
      const reach = Math.round(3 * s) / s
      if (
        !same(left.y, Math.max(m.y, across.y - reach)) ||
        !same(top.x, Math.max(m.x, down.x - reach))
      )
        return 'caps not across the lines'
      if (
        label.x < m.x ||
        label.x + label.width > m.x + m.width ||
        label.y < m.y ||
        label.y + label.height > m.y + m.height
      )
        return 'label outside the monitor'
      if (Math.abs(label.x - (m.x + px)) > 200 || Math.abs(label.y - (m.y + py)) > 200)
        return 'label not near the pointer'
      return null
    }
    let error = problem()
    for (let i = 0; i < 40 && error; i++) {
      await delay(25)
      error = problem()
    }
    const [, across, down, label] = guides()
    const got = {
      label: label.text,
      across: [across.x - m.x, across.width],
      down: [down.y - m.y, down.height],
      labelBox: [label.x, label.y, label.width, label.height],
    }
    log(name, JSON.stringify(got), 'ms', ((GLib.get_monotonic_time() - start) / 1000).toFixed(0))
    if (error) throw Error(`${name}: ${error}`)
  }

  for (const [i, m] of monitors.entries()) {
    const s = m.geometry_scale
    if (s >= 2) {
      await check(`monitor ${i} @${s} left of divider`, m, 150, 200, [100, 120, 200, 190])
      await check(`monitor ${i} @${s} right of divider`, m, 450, 200, [300.5, 120, 229.5, 190])
    } else {
      await check(`monitor ${i} @${s} box`, m, 150, 200, [100, 120, 430, 190])
    }
    if (s > 1) {
      // The lines follow the pointer one physical pixel at a time.
      for (let k = 0; k < 5; k++) {
        const pointer = (Math.floor(50 * s) + k + 0.5) / s
        await check(`monitor ${i} @${s} step ${k}`, m, pointer, 50, [0, 0, m.width, m.height])
      }
      // Only an exact physical row from the capture sees the hairline.
      await check(`monitor ${i} @${s} hairline`, m, 700, (hairlineRow(s) + 0.5) / s, [
        600,
        hairlineRow(s) / s,
        300,
        1 / s,
      ])
      const [, , down] = guides()
      if (!same(down.height, 1 / s))
        throw Error(`hairline: expected a run of one physical pixel, got ${down.height * s}`)
    }
    // The strips end at the monitor's edges, even if another monitor continues the scene.
    await check(`monitor ${i} @${s} background`, m, 50, 50, [0, 0, m.width, m.height])
    await check(`monitor ${i} @${s} far corner`, m, m.width - 1, m.height - 1, [
      0,
      0,
      m.width,
      m.height,
    ])
  }

  // A point between monitors, if the layout leaves a gap.
  const gap = [
    [global.stage.width - 1, 0],
    [0, global.stage.height - 1],
  ].find(
    ([x, y]) =>
      !monitors.some((m) => x >= m.x && x < m.x + m.width && y >= m.y && y < m.y + m.height)
  )
  if (gap) {
    move(...gap)
    await delay(150)
    const [g] = guides()
    const [px, py] = global.get_pointer()
    const inside = monitors.some(
      (m) => px >= m.x && px < m.x + m.width && py >= m.y && py < m.y + m.height
    )
    log(
      'gap',
      JSON.stringify(gap),
      'pointer',
      px,
      py,
      'on a monitor',
      inside,
      'guides visible',
      g.visible
    )
    // Mutter keeps the pointer on a monitor. Then the guides must show for that monitor.
    if (g.visible !== inside) throw Error('guides do not match the pointer position')
    await check('back from gap', monitors[0], 150, 200, [100, 120, 430, 190])
  }

  log('before Escape overview', Main.overview.visible)
  await press(KEY.esc)
  log(
    'after Escape',
    JSON.stringify({
      modal: Main.modalCount,
      base,
      mode: Main.actionMode,
      focus: String(global.stage.get_key_focus()),
      overlays: Main.layoutManager.uiGroup.get_children().filter((w) => w.name === 'edgar-overlay')
        .length,
      overview: Main.overview.visible,
    })
  )
  if (Main.modalCount !== base) throw Error('modal leak')
  for (const layer of layers) layer.destroy()
})
