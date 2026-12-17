// Auto contrast: the lines are red unless the background is too close to red.
// The pixel under the pointer decides. Both lines switch together, and the label keeps its
// color. The same pixel always gives the same color, so there is no gap between limits.

export type Rgb = readonly [number, number, number]

export const LINE_RED: Rgb = [255, 64, 92]
export const BLACK: Rgb = [0, 0, 0]
export const WHITE: Rgb = [255, 255, 255]

// Below this distance (CIELAB ΔE), red lines are hard to see. Raise it to switch on more colors,
// lower it to switch on fewer. Below: pure red (39), hot pink (41.5), dark reds (about 20).
// Above: orange (44 to 51), brown (about 60), mid gray (78), white (88).
const MIN_DISTANCE = 42

// Black and white contrast equally at this luminance: (L + 0.05) / 0.05 = 1.05 / (L + 0.05).
const EQUAL_CONTRAST = Math.sqrt(1.05 * 0.05) - 0.05

/** Perceived color distance (CIELAB ΔE 1976). 0 for equal colors, about 2.3 is just noticeable. */
function distance(a: Rgb, b: Rgb): number {
  const [l1, a1, b1] = lab(a)
  const [l2, a2, b2] = lab(b)
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2)
}

/** sRGB to CIELAB with the D65 white point. */
function lab([r, g, b]: Rgb): Rgb {
  const red = linear(r)
  const green = linear(g)
  const blue = linear(b)
  const x = labScale((0.4124 * red + 0.3576 * green + 0.1805 * blue) / 0.95047)
  const y = labScale(0.2126 * red + 0.7152 * green + 0.0722 * blue)
  const z = labScale((0.0193 * red + 0.1192 * green + 0.9505 * blue) / 1.08883)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}

function labScale(value: number): number {
  return value > 216 / 24389 ? Math.cbrt(value) : ((24389 / 27) * value + 16) / 116
}

/** Relative luminance from 0 (black) to 1 (white), as in WCAG. */
function luminance([r, g, b]: Rgb): number {
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

function linear(channel: number): number {
  const value = channel / 255
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

/** The line color for a background color. Black or white replaces red, whichever contrasts more. */
export function lineColor(background: Rgb): Rgb {
  if (distance(background, LINE_RED) >= MIN_DISTANCE) return LINE_RED
  return luminance(background) > EQUAL_CONTRAST ? BLACK : WHITE
}

export function pixelAt(pixels: Uint8Array, index: number): Rgb {
  const offset = index * 4
  return [pixels[offset]!, pixels[offset + 1]!, pixels[offset + 2]!]
}

export function toCss([r, g, b]: Rgb): string {
  return `rgb(${r}, ${g}, ${b})`
}
