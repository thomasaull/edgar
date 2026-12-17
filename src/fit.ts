import type { Image, Rect } from './geometry.js'

/**
 * Shrink `area` to the content inside it. The background is the most
 * common color on the border of the area. Content is every pixel that differs from it by more
 * than `tolerance` in a color channel. Several objects give one box around all of them.
 *
 * `area` is in image pixels. Returns null if the area holds only background.
 */
export function fitToContent(image: Image, area: Rect, tolerance: number): Rect | null {
  const { x, y, width, height } = area
  if (
    x < 0 ||
    y < 0 ||
    width < 1 ||
    height < 1 ||
    x + width > image.width ||
    y + height > image.height
  ) {
    throw new RangeError('Expected an area inside the image')
  }
  const { pixels, rowstride } = image
  const right = x + width - 1
  const bottom = y + height - 1
  const background = borderColor(image, area)

  function isContent(column: number, row: number): boolean {
    const offset = row * rowstride + column * 4
    for (let channel = 0; channel < 3; channel++) {
      if (Math.abs(pixels[offset + channel]! - background[channel]!) > tolerance) return true
    }
    return false
  }
  function rowHasContent(row: number): boolean {
    for (let column = x; column <= right; column++) if (isContent(column, row)) return true
    return false
  }
  function columnHasContent(column: number, top: number, last: number): boolean {
    for (let row = top; row <= last; row++) if (isContent(column, row)) return true
    return false
  }

  let top = y
  while (top <= bottom && !rowHasContent(top)) top++
  if (top > bottom) return null
  let last = bottom
  while (!rowHasContent(last)) last--
  let left = x
  while (!columnHasContent(left, top, last)) left++
  let end = right
  while (!columnHasContent(end, top, last)) end--
  return { x: left, y: top, width: end - left + 1, height: last - top + 1 }
}

/** The most common color on the border of `area`. */
function borderColor(image: Image, { x, y, width, height }: Rect): [number, number, number] {
  const counts = new Map<number, number>()
  function count(column: number, row: number): void {
    const offset = row * image.rowstride + column * 4
    const color =
      (image.pixels[offset]! << 16) | (image.pixels[offset + 1]! << 8) | image.pixels[offset + 2]!
    counts.set(color, (counts.get(color) ?? 0) + 1)
  }
  for (let column = x; column < x + width; column++) {
    count(column, y)
    count(column, y + height - 1)
  }
  for (let row = y; row < y + height; row++) {
    count(x, row)
    count(x + width - 1, row)
  }
  let best = 0
  let bestCount = -1
  for (const [color, n] of counts) {
    if (n > bestCount) {
      best = color
      bestCount = n
    }
  }
  return [(best >> 16) & 255, (best >> 8) & 255, best & 255]
}
