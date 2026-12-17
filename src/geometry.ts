// Stage coordinates are logical pixels. Captured strips use the physical pixels of one monitor.

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface Run {
  start: number
  length: number
}

export interface Image {
  pixels: Uint8Array
  width: number
  height: number
  rowstride: number
}

export function monitorAt<T extends Rect>(monitors: readonly T[], x: number, y: number) {
  return monitors.find(
    (monitor) =>
      x >= monitor.x &&
      x < monitor.x + monitor.width &&
      y >= monitor.y &&
      y < monitor.y + monitor.height
  )
}

// Clutter maps a logical offset to the physical pixel offset × scale. Pointer coordinates are
// floats, so a pixel's own coordinates can come back slightly below it after the round trip.
const EPSILON = 1e-4

/** The physical pixel under a logical offset, inside a monitor `count` pixels wide or high. */
export function physicalPixel(offset: number, scale: number, count: number): number {
  return Math.min(count - 1, Math.max(0, Math.floor(offset * scale + EPSILON)))
}

/** The physical pixel under a stage position, counted from the monitor's top left corner. */
export function pointerPixel(
  monitor: Rect & { geometry_scale: number },
  stageX: number,
  stageY: number
): [number, number] {
  const scale = monitor.geometry_scale
  return [
    physicalPixel(stageX - monitor.x, scale, Math.round(monitor.width * scale)),
    physicalPixel(stageY - monitor.y, scale, Math.round(monitor.height * scale)),
  ]
}

/** The rectangle with corners on two pixels, both included. */
export function rectBetween([x1, y1]: [number, number], [x2, y2]: [number, number]): Rect {
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.abs(x2 - x1) + 1,
    height: Math.abs(y2 - y1) + 1,
  }
}

export interface Size {
  width: number
  height: number
}

/** The size of a physical rectangle in whole logical pixels, as the labels show it. */
export function logicalSize({ width, height }: Size, scale: number): Size {
  return { width: Math.round(width / scale), height: Math.round(height / scale) }
}

/** `170 × 60` for a label, `170, 60` for the clipboard. */
export function formatSize({ width, height }: Size, separator: string): string {
  return `${width}${separator}${height}`
}

/** Convert a run of physical pixels to logical pixels. */
export function toLogical(run: Run, scale: number): Run {
  return { start: run.start / scale, length: run.length / scale }
}

/** Lines one physical pixel thick, or two from scale 2. */
export function lineThickness(scale: number): number {
  return physicalThickness(scale) / scale
}

function physicalThickness(scale: number): number {
  return Math.max(1, Math.round(scale))
}

/** Logical pixels that an end cap reaches out on each side of its line. */
export const CAP_REACH = 3

/**
 * The two end caps of a line, in physical pixels. `run` is the line along its length, `at` its
 * first pixel across it, and `count` the monitor's pixels across it. Each cap is as thick as the
 * line, covers one end of the line and reaches CAP_REACH logical pixels out on each side.
 */
export function endCaps(
  run: Run,
  at: number,
  scale: number,
  count: number
): { ends: [Run, Run]; across: Run } {
  const thickness = Math.min(physicalThickness(scale), run.length)
  const reach = Math.round(CAP_REACH * scale)
  const start = Math.max(0, at - reach)
  const end = Math.min(count, at + physicalThickness(scale) + reach)
  return {
    ends: [
      { start: run.start, length: thickness },
      { start: run.start + run.length - thickness, length: thickness },
    ],
    across: { start, length: end - start },
  }
}

/**
 * Logical lines to paint so that the texture holds exactly physical pixels `first` to `last`.
 * `start` and `length` are logical, `index` is the texture line for `first`.
 *
 * A painted area starts at physical offset start × scale. If that is not whole, Clutter
 * blends neighboring pixels. At 133 %, only every third logical line starts on a whole pixel.
 */
export function alignedSpan(first: number, last: number, scale: number) {
  const containing = Math.floor((first + 0.5) / scale)
  const end = Math.ceil((last + 1) / scale - EPSILON)
  for (let start = containing; start >= Math.max(0, containing - 8); start--) {
    const origin = start * scale
    if (Math.abs(origin - Math.round(origin)) < 1e-3) {
      return { start, length: Math.max(1, end - start), index: first - Math.round(origin) }
    }
  }
  // No whole start nearby: paint from the containing line and accept the blending.
  return { start: containing, length: Math.max(1, end - containing), index: 0 }
}

/** Like `alignedSpan`, for the single physical pixel `pixel`. */
export function alignedBand(pixel: number, scale: number) {
  return alignedSpan(pixel, pixel, scale)
}

/**
 * Center a label in a box if it fits there. Otherwise center it under the box, or above it if there
 * is no room below. Keep it inside `limit`.
 */
export function boxLabelPosition(box: Rect, width: number, height: number, limit: Rect) {
  const gap = 6
  const x = box.x + (box.width - width) / 2
  if (width + 2 * gap <= box.width && height + 2 * gap <= box.height) {
    return { x, y: box.y + (box.height - height) / 2 }
  }
  const below = box.y + box.height + gap
  const y = below + height <= limit.height ? below : box.y - gap - height
  return {
    x: Math.min(Math.max(0, x), limit.width - width),
    y: Math.min(Math.max(0, y), limit.height - height),
  }
}

/** Place a label next to the pointer and keep it inside `limit`. */
export function labelOffset(pointer: number, size: number, limit: number): number {
  const gap = 16
  return pointer + gap + size <= limit ? pointer + gap : Math.max(0, pointer - gap - size)
}

// A painted band can be several physical pixels thick. Only one line of pixels is needed.

export function rowOf(image: Image, index: number): Uint8Array {
  const start = index * image.rowstride
  return image.pixels.subarray(start, start + image.width * 4)
}

export function columnOf(image: Image, index: number): Uint8Array {
  const column = new Uint8Array(image.height * 4)
  for (let row = 0; row < image.height; row++) {
    const start = row * image.rowstride + index * 4
    column.set(image.pixels.subarray(start, start + 4), row * 4)
  }
  return column
}
