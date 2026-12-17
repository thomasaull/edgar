import { describe, expect, it } from 'vitest'

import { fitToContent } from './fit.js'
import type { Image } from './geometry.js'

type Rgb = [number, number, number]

/** A white image with padding after each row and filled rectangles on it. */
function image(width: number, height: number, fills: [number, number, number, number, Rgb][]) {
  const rowstride = width * 4 + 8
  const pixels = new Uint8Array(rowstride * height).fill(255)
  for (const [x, y, w, h, color] of fills) {
    for (let row = y; row < y + h; row++) {
      for (let column = x; column < x + w; column++) pixels.set(color, row * rowstride + column * 4)
    }
  }
  return { pixels, width, height, rowstride } satisfies Image
}

const DARK: Rgb = [32, 32, 32]
const everything = (img: Image) => ({ x: 0, y: 0, width: img.width, height: img.height })

describe('fitToContent', () => {
  it('fits one object', () => {
    const img = image(40, 30, [[10, 5, 8, 4, DARK]])
    expect(fitToContent(img, everything(img), 12)).toEqual({ x: 10, y: 5, width: 8, height: 4 })
  })

  it('puts one box around several objects, like the words of a text block', () => {
    const img = image(60, 40, [
      [10, 10, 6, 3, DARK],
      [20, 10, 9, 3, DARK],
      [10, 16, 14, 3, DARK],
    ])
    expect(fitToContent(img, everything(img), 12)).toEqual({ x: 10, y: 10, width: 19, height: 9 })
  })

  it('looks only inside the area', () => {
    const img = image(60, 40, [
      [2, 2, 4, 4, DARK],
      [30, 20, 5, 5, DARK],
    ])
    const area = { x: 20, y: 10, width: 30, height: 25 }
    expect(fitToContent(img, area, 12)).toEqual({ x: 30, y: 20, width: 5, height: 5 })
  })

  it('returns null for an area with only background', () => {
    const img = image(20, 20, [])
    expect(fitToContent(img, everything(img), 12)).toBeNull()
  })

  it('ignores differences within the tolerance', () => {
    const img = image(40, 30, [
      [5, 5, 30, 20, [240, 240, 240]],
      [10, 10, 3, 3, DARK],
    ])
    expect(fitToContent(img, everything(img), 20)).toEqual({ x: 10, y: 10, width: 3, height: 3 })
    expect(fitToContent(img, everything(img), 12)).toEqual({ x: 5, y: 5, width: 30, height: 20 })
  })

  it('uses the most common border color as the background', () => {
    // A dark card fills most of the area. Only its light content counts.
    const img = image(40, 30, [
      [0, 0, 40, 30, DARK],
      [12, 8, 5, 6, [250, 250, 250]],
    ])
    expect(fitToContent(img, everything(img), 12)).toEqual({ x: 12, y: 8, width: 5, height: 6 })
  })

  it('rejects an area outside the image', () => {
    const img = image(10, 10, [])
    expect(() => fitToContent(img, { x: 5, y: 0, width: 6, height: 10 }, 12)).toThrow(RangeError)
  })
})
