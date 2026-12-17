import type { Rect, Run } from './geometry.js'

/** Find the contiguous run around the pointer in a packed RGBA row or column. */
export function scanStrip(pixels: Uint8Array, pointer: number, tolerance = 12): Run {
  const count = pixels.length / 4
  if (!Number.isInteger(count) || !Number.isInteger(pointer) || pointer < 0 || pointer >= count) {
    throw new RangeError('Expected an RGBA strip with the pointer inside it')
  }

  const origin = pointer * 4
  function matches(index: number): boolean {
    const offset = index * 4
    // Compare with the original pixel so small changes cannot accumulate across a gradient.
    for (let channel = 0; channel < 3; channel++) {
      if (Math.abs(pixels[offset + channel]! - pixels[origin + channel]!) > tolerance) return false
    }
    return true
  }

  let start = pointer
  let end = pointer
  while (start > 0 && matches(start - 1)) start--
  while (end + 1 < count && matches(end + 1)) end++
  return { start, length: end - start + 1 }
}

/**
 * Stop a run at box sides, like at content edges. `sides` are boundaries between two pixels:
 * side 100 lies between pixels 99 and 100. The run keeps the pointer pixel.
 */
export function clipRun(run: Run, pointer: number, sides: readonly number[]): Run {
  let start = run.start
  let end = run.start + run.length
  for (const side of sides) {
    if (side <= pointer && side > start) start = side
    if (side > pointer && side < end) end = side
  }
  return { start, length: end - start }
}

/**
 * The sides of the boxes that a line crosses. For the row through `row`, these are the left and
 * right sides of each box that covers that row. Swap the axes for a column.
 */
export function sidesAcross(boxes: readonly Rect[], row: number): number[] {
  return boxes
    .filter((box) => row >= box.y && row < box.y + box.height)
    .flatMap((box) => [box.x, box.x + box.width])
}

export function sidesDown(boxes: readonly Rect[], column: number): number[] {
  return boxes
    .filter((box) => column >= box.x && column < box.x + box.width)
    .flatMap((box) => [box.y, box.y + box.height])
}
