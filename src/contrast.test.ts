import { describe, expect, it } from 'vitest'

import { BLACK, LINE_RED, lineColor, pixelAt, type Rgb, WHITE } from './contrast.js'

describe('lineColor', () => {
  it.each<[string, Rgb]>([
    ['white', [255, 255, 255]],
    ['black', [0, 0, 0]],
    ['mid gray', [128, 128, 128]],
    ['cream', [240, 238, 224]],
    ['blue', [53, 132, 228]],
    ['green', [46, 194, 126]],
    ['GNOME orange', [255, 120, 0]],
    ['dark orange', [230, 97, 0]],
    ['brown', [157, 98, 59]],
  ])('keeps red lines on %s', (_, background) => {
    expect(lineColor(background)).toEqual(LINE_RED)
  })

  it.each<[string, Rgb, Rgb]>([
    ['the line color itself', LINE_RED, BLACK],
    ['pure red', [255, 0, 0], BLACK],
    ['hot pink', [255, 105, 180], BLACK],
    ['dark red', [190, 30, 45], WHITE],
    ['GNOME red', [224, 27, 36], WHITE],
    ['salmon', [250, 128, 114], BLACK],
  ])('switches on %s', (_, background, expected) => {
    expect(lineColor(background)).toEqual(expected)
  })
})

describe('pixelAt', () => {
  it('reads RGB and ignores alpha', () => {
    const pixels = Uint8Array.from([1, 2, 3, 4, 10, 20, 30, 40])
    expect(pixelAt(pixels, 1)).toEqual([10, 20, 30])
  })
})
