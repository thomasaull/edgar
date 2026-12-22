// The measuring tools: tolerance keys and the OSD, the plain crosshair while Shift is held, area
// boxes (fit, empty, follow the tolerance, lock with a click or Ctrl+Enter), Enter to copy, and a
// clean exit while a box still moves.
// Run with a scale, for example `tests/headless/run.sh tools 1.25`. EDGAR_TEST_STAGES=boxes,refit
// runs only some stages.

import Clutter from 'gi://Clutter'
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
  shot,
  until,
} from './lib.js'

const STAGES = (
  GLib.getenv('EDGAR_TEST_STAGES') ?? 'tolerance,crosshair,boxes,refit,lock,teardown'
).split(',')

const clipboard = () =>
  new Promise((resolve) =>
    St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD, (_, text) => resolve(text))
  )
/** Run `action` and return the text that it copied, or null. */
async function copiedBy(action) {
  St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, 'before')
  await action()
  const text = await clipboard()
  return text === 'before' ? null : text
}
async function expectNoCopy(name, action) {
  const text = await copiedBy(action)
  log(name, text)
  if (text !== null) throw Error(`${name}: copied ${text}`)
}
/** The box of a drag kept as drawn: it covers the physical pixels under both corners. */
function drawn(mon, [x1, y1], [x2, y2]) {
  const scale = mon.geometry_scale
  const px = (v) => Math.floor(v * scale + 1e-4)
  return [px(x1), px(y1), px(x2) - px(x1) + 1, px(y2) - px(y1) + 1].map((v) => v / scale)
}
const leftovers = () =>
  Main.layoutManager.uiGroup.get_children().filter((c) => c.name?.startsWith('edgar')).length

export default defineTest(async () => {
  const { move, button, key, press, hotkey } = createInput()
  const monitors = Main.layoutManager.monitors
  const settings = edgar().settings

  // White monitors. A faint gray card (13 per channel darker) is an edge at Low but not at Medium.
  // Inside it, a dark element. A second faint card has nothing inside. A "text" block: three dark
  // words with gaps.
  const layers = monitors.map((m) => {
    const layer = new St.Widget({
      x: m.x,
      y: m.y,
      width: m.width,
      height: m.height,
      style: 'background-color: #ffffff;',
    })
    const fills = [
      [100, 100, 300, 200, '#f2f2f2'],
      [200, 150, 50, 30, '#202020'],
      [900, 100, 100, 50, '#f2f2f2'],
      [500, 400, 60, 20, '#202020'],
      [580, 400, 90, 20, '#202020'],
      [500, 440, 140, 20, '#202020'],
    ]
    for (const [x, y, width, height, color] of fills)
      layer.add_child(new St.Widget({ x, y, width, height, style: `background-color: ${color};` }))
    Main.layoutManager.uiGroup.add_child(layer)
    return layer
  })
  await delay(200)

  const base = Main.modalCount
  move(monitors[0].x + 50, monitors[0].y + 200)
  await delay(150)
  await hideOverview()

  let overlay
  async function open() {
    await hotkey()
    overlay = global.stage.get_key_focus()
    if (overlay?.name !== 'edgar-overlay') throw Error('overlay did not open')
  }
  async function close() {
    await press(KEY.esc)
    if (Main.modalCount !== base) throw Error('modal leak')
  }
  const guides = () => guidesOf(overlay)
  const osdBox = () =>
    overlay
      .get_children()
      .map((c) => c.get_first_child?.())
      .find((c) => c?.style_class === 'osd-window')
  const osd = () => osdBox().get_parent()
  const osdText = () =>
    osdBox()
      .get_children()
      .map((c) => c.text)
      .join(' ')
  const layer = () => overlay.get_children().find((c) => c.name === 'edgar-boxes')
  const boxes = () =>
    layer()
      .get_children()
      .filter((c) => c.name === 'edgar-box')
  const labelActors = () =>
    layer()
      .get_children()
      .filter((c) => c instanceof St.Label)
  const boxLabels = () => labelActors().map((c) => c.text)

  async function expectCopy(name, expected, enter = KEY.enter) {
    const text = await copiedBy(() => press(enter))
    log(name, text)
    if (text !== expected) throw Error(`${name}: copied ${text}, expected ${expected}`)
    if (osdText() !== `Copied: ${expected}`) throw Error(`${name}: OSD ${osdText()}`)
  }
  /** Without `release`, the button stays down. */
  async function dragBox(
    mon,
    [x1, y1],
    [x2, y2],
    { shift = false, b = Clutter.BUTTON_PRIMARY, release = true } = {}
  ) {
    if (shift) key(KEY.shift, Clutter.KeyState.PRESSED)
    move(mon.x + x1, mon.y + y1)
    await delay(50)
    button(Clutter.ButtonState.PRESSED, b)
    await delay(50)
    for (let i = 1; i <= 5; i++) {
      move(mon.x + x1 + ((x2 - x1) * i) / 5, mon.y + y1 + ((y2 - y1) * i) / 5)
      await delay(30)
    }
    if (release) button(Clutter.ButtonState.RELEASED, b)
    await delay(50)
    if (shift) key(KEY.shift, Clutter.KeyState.RELEASED)
  }
  async function click(mon, x, y, b = Clutter.BUTTON_PRIMARY) {
    move(mon.x + x, mon.y + y)
    await delay(50)
    button(Clutter.ButtonState.PRESSED, b)
    await delay(50)
    button(Clutter.ButtonState.RELEASED, b)
    await delay(200)
  }
  /** The visible boxes on `mon`, relative to it, must match `expected` within `slack`. */
  async function expectBoxes(name, mon, expected, slack = 1e-3) {
    await until(name, () => {
      const got = boxes()
        .filter((b) => b.opacity === 255 && b.x >= mon.x && b.x < mon.x + mon.width)
        .map((b) => [b.x - mon.x, b.y - mon.y, b.width, b.height])
      if (got.length !== expected.length) return `${got.length} boxes: ${JSON.stringify(got)}`
      for (const [i, e] of expected.entries())
        if (e.some((v, k) => Math.abs(v - got[i][k]) > slack))
          return `box ${i}: ${JSON.stringify(got[i])}, expected ${JSON.stringify(e)}`
      return null
    })
  }
  /** Move the pointer (unless x is undefined) and wait for the label to show `expected`. */
  async function check(name, m, x, y, expected) {
    if (x !== undefined) move(m.x + x, m.y + y)
    await until(name, () => {
      const [g, , , label] = guides()
      if (!g.visible) return 'guides hidden'
      if (!label.visible) return 'label hidden'
      if (label.text !== expected) return `label ${label.text}, expected ${expected}`
      return null
    })
  }

  const m = monitors[0]

  if (STAGES.includes('tolerance')) {
    settings.reset('tolerance')
    if (settings.get_string('tolerance') !== 'medium')
      throw Error(`default tolerance ${settings.get_string('tolerance')}`)
    settings.set_string('tolerance', 'low')
    await open()
    await check('low: faint box stops the line', m, 50, 200, '100 × 800')
    if (overlay.get_cursor_type() !== Clutter.CursorType.CROSSHAIR)
      throw Error(`cursor type ${overlay.get_cursor_type()}`)
    if (osd().visible) throw Error('OSD visible before a change')
    await press(KEY.equal)
    await check('= steps up to medium', m, undefined, undefined, '1280 × 800')
    if (!osd().visible || osdText() !== 'Tolerance: Medium')
      throw Error(`OSD: ${osd().visible} ${osdText()}`)
    await delay(100)
    const [ox, oy] = osdBox().get_transformed_position()
    const [ow, oh] = osdBox().get_transformed_size()
    log('osd box', ox, oy, ow, oh)
    await shot('osd', m.x + 340, m.y + 300, 600, 200)
    if (
      Math.abs(ox + ow / 2 - (m.x + m.width / 2)) > 1 ||
      Math.abs(oy + oh / 2 - (m.y + m.height / 2)) > 1
    )
      throw Error(`OSD not centered: ${ox},${oy} ${ow}x${oh}`)
    if (settings.get_string('tolerance') !== 'medium') throw Error('level not stored')
    await press(KEY.minus)
    await check('- steps down to low', m, undefined, undefined, '100 × 800')
    if (osdText() !== 'Tolerance: Low') throw Error(`OSD: ${osdText()}`)
    await press(KEY.minus)
    await press(KEY.minus)
    if (settings.get_string('tolerance') !== 'zero') throw Error('- does not stop at zero')
    for (const expected of ['low', 'medium', 'high', 'zero']) {
      await press(KEY.t)
      if (settings.get_string('tolerance') !== expected)
        throw Error(`T: expected ${expected}, got ${settings.get_string('tolerance')}`)
    }
    await press(KEY.kpplus)
    await press(KEY.kpplus)
    if (settings.get_string('tolerance') !== 'medium') throw Error('keypad plus')
    await until('OSD hides after 1.5 s', () => (osd().visible ? 'still visible' : null))
    await close()
    await open()
    await check('reopened at medium', m, 50, 200, '1280 × 800')
    settings.set_string('tolerance', 'low')
    await close()
  }

  if (STAGES.includes('crosshair')) {
    settings.set_string('tolerance', 'low')
    await open()
    await check('snapping', m, 50, 200, '100 × 800')
    for (const [i, mon] of monitors.entries()) {
      key(KEY.shift, Clutter.KeyState.PRESSED)
      move(mon.x + 700, mon.y + 450)
      await until(`monitor ${i}: shift shows a plain crosshair`, () => {
        const [g, across, down, label] = guides()
        if (!g.visible) return 'guides hidden'
        if (label.visible) return 'label visible'
        if (capsOf(overlay).some((cap) => cap.visible)) return 'caps visible'
        if (across.x !== mon.x || Math.abs(across.width - mon.width) > 1e-3)
          return `across ${across.x} ${across.width}`
        if (down.y !== mon.y || Math.abs(down.height - mon.height) > 1e-3)
          return `down ${down.y} ${down.height}`
        if (Math.abs(down.x - (mon.x + 700)) > 1 || Math.abs(across.y - (mon.y + 450)) > 1)
          return 'not at the pointer'
        return null
      })
      if (i === 0) await shot('crosshair', mon.x + 400, mon.y + 300, 500, 300)
      key(KEY.shift, Clutter.KeyState.RELEASED)
      await check(
        `monitor ${i}: release snaps again`,
        mon,
        undefined,
        undefined,
        `${mon.width - 640} × ${mon.height}`
      )
    }
    await close()
  }

  if (STAGES.includes('boxes')) {
    settings.set_string('tolerance', 'low')
    log('animations', St.Settings.get().enable_animations, 'force', global.force_animations)
    // Software rendering turns animations off. The box test needs them.
    global.force_animations = true
    log('animations', St.Settings.get().enable_animations)
    await open()
    await check('no boxes yet', m, 450, 430, '1280 × 800')
    await expectCopy('enter copies the crosshair', '1280, 800')
    await dragBox(m, [470, 380], [680, 490])
    // The box moves from the dragged area to the content. Sample it until it arrives.
    const widths = new Set()
    for (let i = 0; i < 100; i++) {
      const [b] = boxes()
      if (b) widths.add(Math.round(b.width))
      if (b && b.width === 170) break
      await delay(4)
    }
    const between = [...widths].filter((w) => w > 170 && w < 211)
    log('box widths while it moves', JSON.stringify([...widths]))
    if (!between.length) throw Error('the box does not move to its content')
    await expectBoxes('drag fits the text block', m, [[500, 400, 170, 60]])
    if (boxLabels().join() !== '170 × 60') throw Error(`box label: ${boxLabels()}`)
    await delay(150)
    const [boxLabel] = labelActors()
    const [lw, lh] = boxLabel.get_transformed_size()
    if (
      Math.abs(boxLabel.x + lw / 2 - (m.x + 585)) > 1 ||
      Math.abs(boxLabel.y + lh / 2 - (m.y + 430)) > 1
    )
      throw Error(`box label not centered in the box: ${boxLabel.x},${boxLabel.y} ${lw}x${lh}`)
    await shot('box', m.x + 400, m.y + 330, 400, 220)
    await check('left of the box: line stops at its side', m, 450, 430, '500 × 800')
    await check('inside the box, between the lines of text', m, 590, 430, '170 × 20')
    await check('right of the box', m, 700, 430, '610 × 800')
    await check('below the box: vertical line stops at it', m, 520, 600, '1280 × 340')
    await expectCopy('enter copies the box, not the crosshair after a move', '170, 60')
    await press(KEY.backspace)
    await expectBoxes('backspace removes the box', m, [])
    await check('box gone', m, 450, 430, '1280 × 800')
    await expectCopy('without boxes, enter copies the crosshair again', '1280, 800')

    await dragBox(m, [470, 380], [680, 490], { shift: true })
    await expectBoxes('shift keeps the box as drawn', m, [[470, 380, 211, 111]])
    await click(m, 300, 600)
    await expectBoxes('a click adds no box', m, [[470, 380, 211, 111]])
    await check('crosshair back after the click', m, 300, 600, '1280 × 500')
    await dragBox(m, [900, 600], [1000, 700])
    await delay(200)
    await expectBoxes('a box on plain background is empty', m, [[470, 380, 211, 111]])
    if (boxes().length !== 2 || boxes()[1].opacity !== 0)
      throw Error('expected one visible and one empty box')

    const m1 = monitors[1]
    await dragBox(m1, [470, 380], [680, 490])
    await expectBoxes(
      `fit on monitor 1 @${m1.geometry_scale}`,
      m1,
      [[500, 400, 170, 60]],
      1 / m1.geometry_scale
    )
    if (boxes().length !== 2)
      throw Error(`the new box did not drop the empty one: ${boxes().length} boxes`)
    await check('monitor 1: left of the box', m1, 450, 430, `500 × ${m1.height}`)
    await expectCopy('monitor 1: enter copies the box in logical pixels', '170, 60')
    await dragBox(m1, [470, 380], [680, 490], { b: Clutter.BUTTON_SECONDARY })
    const drawnBox = drawn(m1, [470, 380], [680, 490])
    await expectBoxes(
      'a right-button drag keeps the box as drawn',
      m1,
      [[500, 400, 170, 60], drawnBox],
      1e-3 + 1 / m1.geometry_scale
    )
    await expectCopy(
      'enter copies the active box',
      `${Math.round(drawnBox[2])}, ${Math.round(drawnBox[3])}`
    )
    await close()
    await open()
    if (boxes().length) throw Error('boxes survive closing')
    await close()
  }

  if (STAGES.includes('refit')) {
    settings.set_string('tolerance', 'low')
    global.force_animations = true
    await open()
    await dragBox(m, [80, 80], [420, 320])
    await expectBoxes('low: the box fits the faint card', m, [[100, 100, 300, 200]])
    await press(KEY.equal)
    await expectBoxes('medium: the box shrinks to the dark element', m, [[200, 150, 50, 30]])
    await press(KEY.minus)
    await expectBoxes('low again: back to the card', m, [[100, 100, 300, 200]])
    await press(KEY.minus)
    await expectBoxes('zero: still the card', m, [[100, 100, 300, 200]])
    await press(KEY.t)
    const A = [100, 100, 300, 200]
    const B = [900, 100, 100, 50]
    const C = [80, 80, 341, 241]
    const count = (n) => {
      if (boxes().length !== n) throw Error(`${boxes().length} box actors, expected ${n}`)
    }
    await dragBox(m, [880, 80], [1020, 170])
    await expectBoxes('low: a second box fits the empty card', m, [A, B])
    await press(KEY.equal)
    await expectBoxes('medium finds nothing: the active box fades out', m, [A])
    count(2)
    await check('the crosshair ignores the empty box', m, 950, 400, '610 × 800')
    await press(KEY.minus)
    await expectBoxes('low again: the empty box comes back', m, [A, B])
    await press(KEY.equal)
    await expectBoxes('medium: empty again', m, [A])
    await dragBox(m, [80, 80], [420, 320], { shift: true })
    await expectBoxes('a new box drops the empty one', m, [A, C])
    count(2)
    await press(KEY.minus)
    await delay(200)
    await expectBoxes('locked boxes and Shift boxes do not follow the tolerance', m, [A, C])
    await dragBox(m, [880, 80], [1020, 170])
    await press(KEY.equal)
    await expectBoxes('another empty box', m, [A, C])
    count(3)
    await press(KEY.backspace)
    await expectBoxes('backspace drops the empty box and removes the last visible one', m, [A])
    count(1)
    if (layer().get_children().length !== 6)
      throw Error(`leftover actors: ${layer().get_children().length}`)
    // At Medium, a drag around the faint card finds nothing. Low then shows the box.
    await dragBox(m, [880, 80], [1020, 170])
    await delay(200)
    await expectBoxes('medium: a new box without content is empty', m, [A])
    count(2)
    await press(KEY.minus)
    await expectBoxes('low: the empty new box finds the card', m, [A, B])
    settings.reset('tolerance')
    await close()
  }

  if (STAGES.includes('lock')) {
    settings.set_string('tolerance', 'low')
    await open()
    const card = [100, 100, 300, 200]
    const labelStyles = () => labelActors().map((c) => c.style)
    await dragBox(m, [80, 80], [420, 320])
    await expectBoxes('the active box fits the card', m, [card])
    await delay(200)
    const [activeStyle] = labelStyles()
    await shot('active', m.x + 50, m.y + 50, 400, 300)
    await click(m, 50, 600, Clutter.BUTTON_SECONDARY)
    if (labelStyles()[0] !== activeStyle) throw Error('a right click locks the box')
    await click(m, 50, 200)
    const [lockedStyle] = labelStyles()
    if (lockedStyle === activeStyle) throw Error('a locked box looks like an active one')
    const expectLooks = (name, ...expected) => {
      const got = labelStyles().map((style) => (style === activeStyle ? 'active' : 'locked'))
      if (got.join() !== expected.join())
        throw Error(`${name}: ${got.join()}, expected ${expected.join()}`)
    }
    await shot('locked', m.x + 50, m.y + 50, 400, 300)
    await check('locked: the crosshair measures', m, 50, 600, '1280 × 800')
    await expectCopy('locked: enter copies the crosshair', '1280, 800')
    await check('low: the second card stops the line', m, 850, 125, '500 × 800')
    await press(KEY.equal)
    await check('medium: the crosshair follows', m, undefined, undefined, '880 × 800')
    await delay(200)
    await expectBoxes('medium: the locked box keeps its size', m, [card])
    await dragBox(m, [880, 80], [1020, 170])
    await delay(200)
    if (boxes().length !== 2) throw Error('expected a locked and an empty box')
    await expectCopy('an empty active box: enter copies the crosshair', '880, 800')
    await click(m, 850, 600)
    if (boxes().length !== 1) throw Error('a click does not drop the empty box')
    await dragBox(m, [470, 380], [680, 490])
    await expectBoxes('a new box is active', m, [card, [500, 400, 170, 60]])
    await expectCopy('a new box: enter copies it', '170, 60')
    await dragBox(m, [900, 600], [1000, 700], { shift: true })
    await delay(200)
    expectLooks('a new box locks the one before', 'locked', 'locked', 'active')
    await expectCopy('enter copies a box kept as drawn', '101, 101')

    // A click with a hand that moves a little: 5 px covered in both directions.
    const count = boxes().length
    await dragBox(m, [50, 600], [54, 604])
    await delay(200)
    if (boxes().length !== count) throw Error('a shaky click draws a box')
    expectLooks('a shaky click locks a box kept as drawn', 'locked', 'locked', 'locked')
    await check('crosshair back after the shaky click', m, 50, 750, '1280 × 800')
    await expectCopy('a locked box kept as drawn: enter copies the crosshair', '1280, 800')
    await press(KEY.backspace)
    await press(KEY.backspace)
    await press(KEY.backspace)
    await expectBoxes('backspace also removes locked boxes', m, [])
    await dragBox(m, [50, 600], [55, 605], { shift: true })
    await expectBoxes('6 px is a drag', m, [[50, 600, 6, 6]])
    await press(KEY.backspace)
    await dragBox(m, [50, 600], [69, 600], { shift: true })
    await expectBoxes('a thin drag is a drag', m, [[50, 600, 20, 1]])
    await press(KEY.backspace)
    // The limit counts logical pixels, also on a scaled monitor.
    const m1 = monitors[1]
    await dragBox(m1, [50, 600], [54, 604], { shift: true })
    await delay(200)
    if (boxes().length) throw Error('monitor 1: a shaky click draws a box')
    await dragBox(m1, [50, 600], [56, 606], { shift: true })
    await expectBoxes(
      `monitor 1: a small drag @${m1.geometry_scale}`,
      m1,
      [drawn(m1, [50, 600], [56, 606])],
      1e-3 + 1 / m1.geometry_scale
    )
    await press(KEY.backspace)

    // Escape cancels a drag. A held Escape repeats, which must not close the overlay.
    await dragBox(m, [470, 380], [680, 490])
    const text = [500, 400, 170, 60]
    await expectBoxes('a box before the canceled drag', m, [text])
    await dragBox(m, [700, 600], [800, 700], { release: false })
    if (labelActors().length !== 2) throw Error('no preview during the drag')
    key(KEY.esc, Clutter.KeyState.PRESSED)
    await delay(1000)
    key(KEY.esc, Clutter.KeyState.RELEASED)
    await delay(50)
    if (global.stage.get_key_focus() !== overlay) throw Error('Escape in a drag closes Edgar')
    if (labelActors().length !== 1) throw Error('Escape leaves the preview')
    await check('crosshair back after Escape', m, 50, 750, '1280 × 800')
    button(Clutter.ButtonState.RELEASED)
    await delay(200)
    await expectBoxes('a canceled drag adds no box', m, [text])
    expectLooks('a canceled drag keeps the box active', 'active')
    await dragBox(m, [700, 600], [800, 700], { release: false })
    move(m.x + 701, m.y + 601)
    await delay(50)
    button(Clutter.ButtonState.RELEASED)
    await delay(200)
    await expectBoxes('a drag back to its start adds no box', m, [text])
    expectLooks('a drag back to its start keeps the box active', 'active')
    await press(KEY.backspace)

    await dragBox(m, [470, 380], [680, 490])
    await expectBoxes('a fitted box for Ctrl+Enter', m, [[500, 400, 170, 60]])
    expectLooks('before Ctrl+Enter', 'active')
    await expectCopy('keypad enter copies the active box', '170, 60', KEY.kpenter)
    await expectNoCopy('held Ctrl+Enter, Ctrl released first', async () => {
      key(KEY.ctrl, Clutter.KeyState.PRESSED)
      key(KEY.enter, Clutter.KeyState.PRESSED)
      await delay(900)
      key(KEY.ctrl, Clutter.KeyState.RELEASED)
      await delay(200)
      key(KEY.enter, Clutter.KeyState.RELEASED)
      await delay(200)
    })
    expectLooks('Ctrl+Enter locks the box', 'locked')
    await press(KEY.backspace)
    await dragBox(m, [470, 380], [680, 490])
    await expectBoxes('a fitted box for Ctrl+keypad Enter', m, [text])
    await expectNoCopy('Ctrl+keypad Enter', () => press(KEY.ctrl, KEY.kpenter))
    expectLooks('Ctrl+keypad Enter locks the box', 'locked')

    // During a drag, there is no crosshair measurement to copy.
    await check('before a drag', m, 50, 750, '1280 × 800')
    await dragBox(m, [50, 750], [150, 780], { release: false })
    await expectNoCopy('enter during a drag', () => press(KEY.enter))
    button(Clutter.ButtonState.RELEASED)
    await delay(200)
    settings.reset('tolerance')
    await close()
  }

  if (STAGES.includes('teardown')) {
    // Close and disable while a box moves, the OSD timer runs and a re-fit waits for its capture.
    for (const how of ['escape', 'disable']) {
      settings.set_string('tolerance', 'low')
      await open()
      move(m.x + 80, m.y + 80)
      await delay(50)
      button(Clutter.ButtonState.PRESSED)
      for (let i = 1; i <= 3; i++) {
        move(m.x + 80 + 110 * i, m.y + 80 + 80 * i)
        await delay(20)
      }
      button(Clutter.ButtonState.RELEASED)
      key(KEY.equal, Clutter.KeyState.PRESSED)
      key(KEY.equal, Clutter.KeyState.RELEASED)
      await delay(5)
      if (how === 'escape') {
        key(KEY.esc, Clutter.KeyState.PRESSED)
        key(KEY.esc, Clutter.KeyState.RELEASED)
      } else {
        // The extension manager would also restart this test extension. Call Edgar directly.
        edgar().disable()
      }
      // Longer than the OSD timer (1.5 s), so a leaked timeout would fire on destroyed actors.
      await delay(2000)
      log(
        how,
        JSON.stringify({
          modal: Main.modalCount,
          base,
          leftovers: leftovers(),
          focus: String(global.stage.get_key_focus()),
          mode: Main.actionMode,
        })
      )
      if (Main.modalCount !== base) throw Error(`${how}: modal leak`)
      if (leftovers()) throw Error(`${how}: ${leftovers()} actors left`)
      if (how === 'disable') {
        edgar().enable()
        await delay(300)
        await open()
        await check('works again after enable', m, 450, 430, '1280 × 800')
        await close()
      }
    }
    settings.reset('tolerance')
  }

  for (const scene of layers) scene.destroy()
})
