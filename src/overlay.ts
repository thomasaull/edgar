import Clutter from 'gi://Clutter'
import type Gio from 'gi://Gio'
import GLib from 'gi://GLib'
import Shell from 'gi://Shell'
import St from 'gi://St'
import * as Main from 'resource:///org/gnome/shell/ui/main.js'

import { addBoxLayer, LABEL_STYLE } from './boxes.js'
import { captureArea, captureStrips, type Monitor } from './capture.js'
import { lineColor, LINE_RED, pixelAt, type Rgb, toCss } from './contrast.js'
import { clipRun, scanStrip, sidesAcross, sidesDown } from './edges.js'
import { fitToContent } from './fit.js'
import {
  endCaps,
  formatSize,
  labelOffset,
  lineThickness,
  logicalSize,
  monitorAt,
  pointerPixel,
  type Rect,
  rectBetween,
  type Run,
  type Size,
  toLogical,
} from './geometry.js'
import { createMeasurementQueue } from './measurements.js'
import { addOsd } from './osd.js'
import { levelById, nextLevel, stepLevel, type ToleranceLevel } from './tolerance.js'

// A drag that covers less than this in both directions, in logical pixels, is a click. The hand can
// move a little during a click, and a click must lock the active box, not draw a tiny one.
const MIN_DRAG = 6

function now(): number {
  return GLib.get_monotonic_time() / 1000
}

function shiftHeld(state: Clutter.ModifierType): boolean {
  return (state & Clutter.ModifierType.SHIFT_MASK) !== 0
}

function ctrlHeld(state: Clutter.ModifierType): boolean {
  return (state & Clutter.ModifierType.CONTROL_MASK) !== 0
}

export function openOverlay(toggleAction: number, settings: Gio.Settings): St.Widget | null {
  if (Main.layoutManager.monitors.length === 0) return null

  // One overlay across all monitors. Each measurement uses the monitor under the pointer.
  const overlay = new St.Widget({
    name: 'edgar-overlay',
    reactive: true,
    can_focus: true,
    clip_to_allocation: true,
    x: 0,
    y: 0,
    width: global.stage.width,
    height: global.stage.height,
  })

  try {
    let level = levelById(settings.get_string('tolerance'))
    let closed = false
    overlay.connect('destroy', () => {
      closed = true
    })
    // Children are drawn in order: boxes, then the crosshair, then the OSD on top.
    const boxes = addBoxLayer(overlay)
    const crosshair = addCrosshair(overlay, {
      tolerance: () => level.value,
      boxes: (monitor) => boxes.on(monitor),
    })
    const showOsd = addOsd(overlay)

    function setLevel(next: ToleranceLevel): void {
      level = next
      settings.set_string('tolerance', level.id)
      const [x, y] = global.get_pointer()
      const monitor = monitorAt(Main.layoutManager.monitors, x, y)
      if (monitor) showOsd(monitor, 'Tolerance:', level.name)
      crosshair.refresh()
      void refitBox()
    }

    // The active box fits its content again at the new tolerance. Only the last key press counts.
    let refits = 0
    async function refitBox(): Promise<void> {
      const fitted = boxes.fitted()
      if (!fitted) return
      const refit = ++refits
      const rect = await fitArea(fitted.monitor, fitted.area)
      if (closed || refit !== refits) return
      boxes.refit(fitted, rect)
      crosshair.refresh()
    }

    /** Copy the active box, or else the crosshair measurement, as `width, height`. */
    function copy(): void {
      const box = boxes.active()
      const size = box ? logicalSize(box.rect, box.monitor.geometry_scale) : crosshair.measurement()
      if (!size) return
      const text = formatSize(size, ', ')
      St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, text)
      const [x, y] = global.get_pointer()
      const monitor = monitorAt(Main.layoutManager.monitors, x, y)
      if (monitor) showOsd(monitor, 'Copied:', text)
    }

    // Drag a box with the primary button. It shrinks to the content inside it, unless Shift is held
    // at the release. A drag with the secondary button keeps the box as drawn.
    // Without content, the box is empty: invisible, but a tolerance change can still fill it.
    // A primary click without a drag locks the active box, like Ctrl+Enter. A drag that ends back at
    // its start does nothing: `moved` says that it was not a click.
    let drag: {
      monitor: Monitor
      start: [number, number]
      button: number
      moved: boolean
    } | null = null

    function dragArea(stageX: number, stageY: number): Rect | null {
      if (!drag) return null
      const area = rectBetween(drag.start, pointerPixel(drag.monitor, stageX, stageY))
      const scale = drag.monitor.geometry_scale
      return area.width / scale < MIN_DRAG && area.height / scale < MIN_DRAG ? null : area
    }

    /** Drop the drag and its preview. The boxes stay as they are. */
    function cancelDrag(): void {
      drag = null
      boxes.preview(null)
      crosshair.pause(false)
    }

    async function finishDrag(stageX: number, stageY: number, fit: boolean): Promise<void> {
      if (!drag) return
      const { monitor, button, moved } = drag
      const area = dragArea(stageX, stageY)
      if (!area) {
        cancelDrag()
        if (button === Clutter.BUTTON_PRIMARY && !moved) boxes.lock()
        return
      }
      drag = null
      if (fit) {
        const rect = await fitArea(monitor, area)
        if (closed) return
        boxes.keep({ monitor, rect: rect ?? area }, area, !rect)
      } else {
        boxes.keep({ monitor, rect: area }, null)
      }
      crosshair.pause(false)
    }

    /** The content inside `area`, in the monitor's physical pixels, or null. */
    async function fitArea(monitor: Monitor, area: Rect): Promise<Rect | null> {
      try {
        const captured = await captureArea(overlay, monitor, area)
        const content = fitToContent(captured.image, captured.area, level.value)
        if (!content) return null
        return {
          x: area.x + content.x - captured.area.x,
          y: area.y + content.y - captured.area.y,
          width: content.width,
          height: content.height,
        }
      } catch (error) {
        console.error('[Edgar] Could not fit the box to its content', error)
        return null
      }
    }

    overlay.connect('button-press-event', (_actor, event) => {
      const button = event.get_button()
      if (drag || (button !== Clutter.BUTTON_PRIMARY && button !== Clutter.BUTTON_SECONDARY)) {
        return Clutter.EVENT_STOP
      }
      const [x, y] = event.get_coords()
      const monitor = monitorAt(Main.layoutManager.monitors, x, y)
      if (monitor) {
        drag = { monitor, start: pointerPixel(monitor, x, y), button, moved: false }
        crosshair.pause(true)
      }
      return Clutter.EVENT_STOP
    })
    overlay.connect('motion-event', (_actor, event) => {
      const [x, y] = event.get_coords()
      if (drag) {
        const rect = dragArea(x, y)
        if (rect) drag.moved = true
        boxes.preview(rect && { monitor: drag.monitor, rect })
      } else {
        crosshair.moveTo(x, y, !shiftHeld(event.get_state()))
      }
      return Clutter.EVENT_STOP
    })
    overlay.connect('button-release-event', (_actor, event) => {
      const button = event.get_button()
      if (!drag || button !== drag.button) return Clutter.EVENT_STOP
      const [x, y] = event.get_coords()
      const fit = button === Clutter.BUTTON_PRIMARY && !shiftHeld(event.get_state())
      void finishDrag(x, y, fit)
      return Clutter.EVENT_STOP
    })

    overlay.connect('key-press-event', (_actor, event) => {
      if (drag && event.get_key_symbol() === Clutter.KEY_Escape) {
        cancelDrag()
        return Clutter.EVENT_STOP
      }
      if (shouldClose(event, toggleAction)) {
        overlay.destroy()
        return Clutter.EVENT_STOP
      }
      switch (event.get_key_symbol()) {
        case Clutter.KEY_plus:
        case Clutter.KEY_equal:
        case Clutter.KEY_KP_Add:
          setLevel(stepLevel(level, 1))
          break
        case Clutter.KEY_minus:
        case Clutter.KEY_underscore:
        case Clutter.KEY_KP_Subtract:
          setLevel(stepLevel(level, -1))
          break
        case Clutter.KEY_t:
        case Clutter.KEY_T:
          setLevel(nextLevel(level))
          break
        case Clutter.KEY_Return:
        case Clutter.KEY_KP_Enter:
        case Clutter.KEY_ISO_Enter:
          // A held Ctrl+Enter repeats as a plain Enter once Ctrl is up. That must not copy.
          if (event.get_flags() & Clutter.EventFlags.FLAG_REPEATED) break
          if (ctrlHeld(event.get_state())) boxes.lock()
          else copy()
          break
        case Clutter.KEY_BackSpace:
        case Clutter.KEY_Delete:
          boxes.removeLast()
          crosshair.refresh()
          break
        case Clutter.KEY_Shift_L:
        case Clutter.KEY_Shift_R:
          crosshair.setSnapping(false)
          break
      }
      return Clutter.EVENT_STOP
    })
    overlay.connect('key-release-event', (_actor, event) => {
      const key = event.get_key_symbol()
      if (key === Clutter.KEY_Shift_L || key === Clutter.KEY_Shift_R) crosshair.setSnapping(true)
      return Clutter.EVENT_STOP
    })
    Main.layoutManager.connectObject('monitors-changed', () => overlay.destroy(), overlay)
    Main.layoutManager.uiGroup.add_child(overlay)
    // A "+" pointer. It belongs to the overlay, so it goes away with it.
    overlay.set_cursor_type(Clutter.CursorType.CROSSHAIR)
    // GNOME Shell 51 calls popModal when the actor is destroyed. In the SYSTEM_MODAL mode, the Shell
    // lets its screenshot keys through, but no shortcut that opens a menu, unlike in the POPUP mode.
    Main.pushModal(overlay, { actionMode: Shell.ActionMode.SYSTEM_MODAL })
    crosshair.start()
    return overlay
  } catch (error) {
    overlay.destroy()
    console.error('[Edgar] Could not open overlay', error)
    return null
  }
}

interface CrosshairOptions {
  tolerance(): number
  /** Boxes on a monitor, in its physical pixels. The lines stop at their sides. */
  boxes(monitor: Monitor): Rect[]
}

function createCap(): St.Widget {
  return new St.Widget({ name: 'edgar-cap' })
}

function addCrosshair(overlay: St.Widget, options: CrosshairOptions) {
  const horizontal = new St.Widget({ name: 'edgar-across' })
  const vertical = new St.Widget({ name: 'edgar-down' })
  // Two end caps per line.
  const horizontalCaps: [St.Widget, St.Widget] = [createCap(), createCap()]
  const verticalCaps: [St.Widget, St.Widget] = [createCap(), createCap()]
  const caps = [...horizontalCaps, ...verticalCaps]
  let color = LINE_RED
  function paintLines(): void {
    const style = `background-color: ${toCss(color)};`
    for (const line of [horizontal, vertical, ...caps]) line.style = style
  }
  paintLines()
  const label = new St.Label({ name: 'edgar-label', style: LABEL_STYLE })
  const guides = new St.Widget({
    name: 'edgar-guides',
    width: overlay.width,
    height: overlay.height,
    visible: false,
  })
  for (const child of [horizontal, vertical, ...caps, label]) guides.add_child(child)
  overlay.add_child(guides)

  // Positions are physical pixels from the monitor's top left corner. Lines sit on the
  // physical pixel grid, so at fractional scales they match the pointer and move one pixel at a time.
  function draw(
    monitor: Monitor,
    pixelX: number,
    pixelY: number,
    across: Run,
    down: Run,
    lines: Rgb,
    labelled: boolean
  ) {
    const scale = monitor.geometry_scale
    if (lines !== color) {
      color = lines
      paintLines()
    }
    const x = pixelX / scale
    const y = pixelY / scale
    const width = toLogical(across, scale)
    const height = toLogical(down, scale)
    const thickness = lineThickness(scale)
    horizontal.set_position(monitor.x + width.start, monitor.y + y)
    horizontal.set_size(width.length, thickness)
    vertical.set_position(monitor.x + x, monitor.y + height.start)
    vertical.set_size(thickness, height.length)
    // The plain crosshair has no caps: its lines end at the monitor, not at an edge.
    for (const cap of caps) cap.visible = labelled
    if (labelled) {
      // Spans in physical pixels, from the monitor's top left corner.
      const place = (actor: St.Widget, columns: Run, rows: Run) => {
        actor.set_position(monitor.x + columns.start / scale, monitor.y + rows.start / scale)
        actor.set_size(columns.length / scale, rows.length / scale)
      }
      const ofHorizontal = endCaps(across, pixelY, scale, Math.round(monitor.height * scale))
      const ofVertical = endCaps(down, pixelX, scale, Math.round(monitor.width * scale))
      place(horizontalCaps[0], ofHorizontal.ends[0], ofHorizontal.across)
      place(horizontalCaps[1], ofHorizontal.ends[1], ofHorizontal.across)
      place(verticalCaps[0], ofVertical.across, ofVertical.ends[0])
      place(verticalCaps[1], ofVertical.across, ofVertical.ends[1])
    }
    label.visible = labelled
    measured = labelled ? logicalSize({ width: across.length, height: down.length }, scale) : null
    if (measured) {
      label.text = formatSize(measured, ' × ')
      const [, , labelWidth, labelHeight] = label.get_preferred_size()
      label.set_position(
        monitor.x + labelOffset(x, labelWidth, monitor.width),
        monitor.y + labelOffset(y, labelHeight, monitor.height)
      )
    }
    guides.show()
  }

  const logTimings = GLib.getenv('EDGAR_TIMINGS') === '1'
  let requestedAt = 0
  // Shift may still be down from the shortcut that opened the overlay.
  let snapping = !shiftHeld(global.get_pointer()[2])
  // A drag hides the crosshair.
  let paused = false
  // What the label shows, in logical pixels. The plain crosshair measures nothing.
  let measured: Size | null = null

  async function measure(stageX: number, stageY: number): Promise<void> {
    const monitor = monitorAt(Main.layoutManager.monitors, stageX, stageY)
    if (!monitor || paused) {
      guides.hide()
      measured = null
      return
    }

    const start = logTimings ? now() : 0
    const wait = start - requestedAt
    const scale = monitor.geometry_scale
    const [pixelX, pixelY] = pointerPixel(monitor, stageX, stageY)
    if (!snapping) {
      const across = { start: 0, length: Math.round(monitor.width * scale) }
      const down = { start: 0, length: Math.round(monitor.height * scale) }
      draw(monitor, pixelX, pixelY, across, down, LINE_RED, false)
      return
    }
    const [row, column] = await captureStrips(overlay, monitor, pixelX, pixelY)
    // Shift or a drag started during the capture. The next measurement draws the right thing.
    if (queue.closed || !snapping || paused) return
    const boxes = options.boxes(monitor)
    const tolerance = options.tolerance()
    const across = clipRun(scanStrip(row, pixelX, tolerance), pixelX, sidesAcross(boxes, pixelY))
    const down = clipRun(scanStrip(column, pixelY, tolerance), pixelY, sidesDown(boxes, pixelX))
    // Both lines lie on pixels close to the one under the pointer, so one color fits both.
    draw(monitor, pixelX, pixelY, across, down, lineColor(pixelAt(row, pixelX)), true)
    if (logTimings) {
      console.log(`[Edgar] wait ${wait.toFixed(1)} ms, measure ${(now() - start).toFixed(1)} ms`)
    }
  }

  const queue = createMeasurementQueue(now, measure, (error) => {
    overlay.destroy()
    console.error('[Edgar] Could not measure the screen', error)
  })
  overlay.connect('destroy', queue.close)

  let last: [number, number] = [0, 0]
  function request(stageX: number, stageY: number): void {
    if (logTimings) requestedAt = now()
    last = [stageX, stageY]
    queue.request(stageX, stageY)
  }

  return {
    start(): void {
      const [x, y] = global.get_pointer()
      request(x, y)
    },
    moveTo(stageX: number, stageY: number, snap: boolean): void {
      // Every motion carries the modifier state. That also covers a missed key release.
      snapping = snap
      request(stageX, stageY)
    },
    /** The size that the label shows, or null. */
    measurement(): Size | null {
      return measured
    },
    /** Measure again at the last pointer position, for example after a tolerance change. */
    refresh(): void {
      request(...last)
    },
    /** Without snapping, the lines cross the whole monitor and nothing is captured. */
    setSnapping(on: boolean): void {
      if (on === snapping) return
      snapping = on
      request(...last)
    },
    pause(on: boolean): void {
      paused = on
      if (on) {
        guides.hide()
        measured = null
      } else {
        const [x, y] = global.get_pointer()
        request(x, y)
      }
    },
  }
}

function shouldClose(event: Clutter.Event, toggleAction: number): boolean {
  try {
    // A held key must not close the overlay: neither the shortcut that opened it, nor the Escape that
    // canceled a drag.
    if (event.get_flags() & Clutter.EventFlags.FLAG_REPEATED) return false
    if (event.get_key_symbol() === Clutter.KEY_Escape) return true

    // The modal grab blocks global shortcuts. Ask Mutter which action this key would trigger.
    const action = global.display.get_keybinding_action(event.get_key_code(), event.get_state())
    return action === toggleAction
  } catch (error) {
    console.error('[Edgar] Could not handle key press', error)
    return true
  }
}
