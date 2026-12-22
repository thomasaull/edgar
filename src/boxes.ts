import Clutter from 'gi://Clutter'
import St from 'gi://St'

import type { Monitor } from './capture.js'
import { boxLabelPosition, formatSize, lineThickness, logicalSize, type Rect } from './geometry.js'

export const LABEL_STYLE =
  'background-color: #222226; color: white; padding: 4px 8px; border-radius: 6px;'

// A drag shows a pale box. A finished box is a little stronger. The active box has a red label,
// not a stronger fill, so that its content stays easy to see while the tolerance changes.
const FINISHED = { fill: 'rgba(255, 64, 92, 0.18)', sides: 'rgb(255, 64, 92)' }
const LOOK = {
  preview: { fill: 'rgba(255, 64, 92, 0.1)', sides: 'rgba(255, 64, 92, 0.6)', label: LABEL_STYLE },
  active: { ...FINISHED, label: `${LABEL_STYLE} background-color: #c0183a;` },
  locked: { ...FINISHED, label: LABEL_STYLE },
}

// A new box moves to its content in about four frames.
const FIT_MS = 80

/** A box on one monitor. `rect` counts physical pixels from the monitor's top left corner. */
export interface Box {
  monitor: Monitor
  rect: Rect
}

/** The active box, fitted to the content of `area`. It follows tolerance changes. */
export interface FittedBox {
  readonly monitor: Monitor
  readonly area: Rect
}

/** The actors of one box: a fill, four sides just outside it, and a `W × H` label. */
function createBoxActors(layer: St.Widget) {
  const fill = new St.Widget()
  const sides = Array.from({ length: 4 }, () => new St.Widget())
  const label = new St.Label()
  for (const actor of [fill, ...sides, label]) layer.add_child(actor)

  function setLook(look: (typeof LOOK)[keyof typeof LOOK]): void {
    fill.style = `background-color: ${look.fill};`
    for (const side of sides) side.style = `background-color: ${look.sides};`
    label.style = look.label
  }

  /** Show `box`, moving there over `duration` ms if it is not 0. Opacity 0 hides the box. */
  function place({ monitor, rect }: Box, duration: number, opacity = 255): void {
    const scale = monitor.geometry_scale
    const x = monitor.x + rect.x / scale
    const y = monitor.y + rect.y / scale
    const width = rect.width / scale
    const height = rect.height / scale
    const t = lineThickness(scale)
    label.text = formatSize(logicalSize(rect, scale), ' × ')
    const [, , labelWidth, labelHeight] = label.get_preferred_size()
    const position = boxLabelPosition(
      { x: x - monitor.x, y: y - monitor.y, width, height },
      labelWidth,
      labelHeight,
      monitor
    )
    const targets: [St.Widget, Partial<Rect>][] = [
      [fill, { x, y, width, height }],
      [sides[0]!, { x: x - t, y: y - t, width: width + 2 * t, height: t }],
      [sides[1]!, { x: x - t, y: y + height, width: width + 2 * t, height: t }],
      [sides[2]!, { x: x - t, y, width: t, height }],
      [sides[3]!, { x: x + width, y, width: t, height }],
      [label, { x: monitor.x + Math.round(position.x), y: monitor.y + Math.round(position.y) }],
    ]
    for (const [actor, geometry] of targets) {
      const target = { ...geometry, opacity }
      actor.remove_all_transitions()
      if (duration > 0) {
        actor.ease({ ...target, duration, mode: Clutter.AnimationMode.EASE_OUT_CUBIC })
      } else {
        actor.set(target)
      }
    }
  }

  return {
    fill,
    setLook,
    place,
    destroy(): void {
      for (const actor of [fill, ...sides, label]) actor.destroy()
    },
  }
}

/**
 * Area boxes and the box that a drag would make. The layer is part of the overlay, so the
 * captures never see it.
 *
 * A new box is active until it is locked (`lock`) or another box takes its place. If the active box
 * was fitted, it follows the tolerance. If a tolerance finds no content, the box becomes empty: it
 * fades out, but keeps its area, so a later tolerance can bring it back. Locking drops an empty box.
 */
export function addBoxLayer(overlay: St.Widget) {
  const layer = new St.Widget({ name: 'edgar-boxes', width: overlay.width, height: overlay.height })
  overlay.add_child(layer)
  interface Entry extends Box {
    /** The dragged area, if the box was fitted to its content. */
    area: Rect | null
    empty: boolean
    actors: ReturnType<typeof createBoxActors>
  }
  const boxes: Entry[] = []
  let preview: ReturnType<typeof createBoxActors> | null = null
  // The box that Enter copies. The tolerance keys change it too, unless it was kept as drawn.
  let active: Entry | null = null

  function remove(entry: Entry): void {
    boxes.splice(boxes.indexOf(entry), 1)
    entry.actors.destroy()
    if (entry === active) active = null
  }

  /** The active box keeps its size from now on. If it is empty, it goes away. */
  function lock(): void {
    if (active?.empty) remove(active)
    active?.actors.setLook(LOOK.locked)
    active = null
  }

  return {
    /** Show the box that a drag would make, or nothing. */
    preview(box: Box | null): void {
      if (!box) {
        preview?.destroy()
        preview = null
        return
      }
      if (!preview) {
        preview = createBoxActors(layer)
        preview.setLook(LOOK.preview)
      }
      preview.place(box, 0)
    },
    /**
     * Turn the preview into the active box at `box`. It moves there from the dragged area. Pass
     * the area if the box was fitted to it, so that the box can follow the tolerance. An empty box
     * fades out; a later tolerance can still find content in its area.
     */
    keep(box: Box, area: Rect | null, empty = false): void {
      lock()
      const actors = preview ?? createBoxActors(layer)
      preview = null
      actors.fill.name = 'edgar-box'
      actors.setLook(LOOK.active)
      actors.place(box, FIT_MS, empty ? 0 : 255)
      active = { ...box, area, empty, actors }
      boxes.push(active)
    },
    /** The box that follows the tolerance, if any. */
    fitted(): FittedBox | null {
      return active?.area ? { monitor: active.monitor, area: active.area } : null
    },
    /**
     * Move the box that follows the tolerance to new content, or empty it if there is none.
     * `fitted` must still be the box that `fitted()` returns; otherwise nothing happens.
     */
    refit(fitted: FittedBox, rect: Rect | null): void {
      if (!active || active.area !== fitted.area) return
      active.empty = !rect
      if (rect) active.rect = rect
      active.actors.place(active, FIT_MS, rect ? 255 : 0)
    },
    /** Remove the last visible box, active or locked. An empty active box goes too. */
    removeLast(): void {
      if (active?.empty) remove(active)
      const last = boxes.at(-1)
      if (last) remove(last)
    },
    /** The active box, if there is one and it is visible. */
    active(): Box | null {
      return active && !active.empty ? active : null
    },
    /** The visible boxes on a monitor, in its physical pixels. */
    on(monitor: Monitor): Rect[] {
      return boxes.filter((box) => box.monitor === monitor && !box.empty).map((box) => box.rect)
    },
    lock,
  }
}
