import { describe, expect, it } from 'vitest'

import {
  alignedBand,
  alignedSpan,
  columnOf,
  formatSize,
  labelOffset,
  boxLabelPosition,
  endCaps,
  lineThickness,
  logicalSize,
  monitorAt,
  physicalPixel,
  pointerPixel,
  rectBetween,
  rowOf,
  toLogical,
} from './geometry.js'

describe('monitorAt', () => {
  const left = { x: 0, y: 0, width: 1280, height: 800 }
  const right = { x: 1280, y: 0, width: 2048, height: 1280 }

  it('finds the monitor that contains the point, edges included on the start side', () => {
    expect(monitorAt([left, right], 0, 0)).toBe(left)
    expect(monitorAt([left, right], 1279.9, 799.9)).toBe(left)
    expect(monitorAt([left, right], 1280, 0)).toBe(right)
    expect(monitorAt([left, right], 3327, 1279)).toBe(right)
  })

  it('finds no monitor in the gaps of an uneven layout', () => {
    expect(monitorAt([left, right], 100, 900)).toBeUndefined()
    expect(monitorAt([left, right], 3328, 0)).toBeUndefined()
  })
})

describe('physicalPixel', () => {
  it('maps a logical offset to the physical pixel under it', () => {
    expect(physicalPixel(100, 1, 1280)).toBe(100)
    expect(physicalPixel(100.5, 2, 2560)).toBe(201)
    expect(physicalPixel(100, 1.25, 2560)).toBe(125)
  })

  it('keeps the fraction of the pointer position', () => {
    const scale = 1.3333333730697632
    expect(physicalPixel(35.6, scale, 1384)).toBe(47)
    expect(physicalPixel(35.2, scale, 1384)).toBe(46)
  })

  it('survives the float round trip of a pixel position', () => {
    const scale = 1.3333333730697632
    expect(physicalPixel(134 / scale, scale, 1384)).toBe(134)
  })

  it('stays inside the monitor', () => {
    expect(physicalPixel(-0.5, 2, 2560)).toBe(0)
    expect(physicalPixel(1280, 2, 2560)).toBe(2559)
  })
})

describe('pointerPixel', () => {
  it('counts physical pixels from the monitor corner and stays inside the monitor', () => {
    const monitor = { x: 1280, y: 0, width: 2048, height: 1280, geometry_scale: 1.25 }
    expect(pointerPixel(monitor, 1380, 10.5)).toEqual([125, 13])
    expect(pointerPixel(monitor, 9999, -5)).toEqual([2559, 0])
  })
})

describe('rectBetween', () => {
  it('includes both corners in any drag direction', () => {
    expect(rectBetween([10, 20], [12, 25])).toEqual({ x: 10, y: 20, width: 3, height: 6 })
    expect(rectBetween([12, 25], [10, 20])).toEqual({ x: 10, y: 20, width: 3, height: 6 })
    expect(rectBetween([5, 5], [5, 5])).toEqual({ x: 5, y: 5, width: 1, height: 1 })
  })
})

describe('logicalSize', () => {
  it('rounds to whole logical pixels', () => {
    expect(logicalSize({ width: 212, height: 75 }, 1.25)).toEqual({ width: 170, height: 60 })
    expect(logicalSize({ width: 213, height: 75 }, 1.25)).toEqual({ width: 170, height: 60 })
    expect(logicalSize({ width: 341, height: 241 }, 1)).toEqual({ width: 341, height: 241 })
  })
})

describe('formatSize', () => {
  it('joins width and height', () => {
    expect(formatSize({ width: 170, height: 60 }, ' × ')).toBe('170 × 60')
    expect(formatSize({ width: 170, height: 60 }, ', ')).toBe('170, 60')
  })
})

describe('toLogical', () => {
  it('keeps runs unchanged at scale 1', () => {
    expect(toLogical({ start: 200, length: 430 }, 1)).toEqual({ start: 200, length: 430 })
  })

  it('divides by the scale', () => {
    expect(toLogical({ start: 400, length: 860 }, 2)).toEqual({ start: 200, length: 430 })
    expect(toLogical({ start: 125, length: 538 }, 1.25)).toEqual({ start: 100, length: 430.4 })
  })
})

describe('lineThickness', () => {
  it('is one physical pixel below scale 1.5 and two at scale 2', () => {
    expect(lineThickness(1)).toBe(1)
    expect(lineThickness(1.25)).toBe(0.8)
    expect(lineThickness(2)).toBe(1)
  })
})

describe('endCaps', () => {
  it('covers the end pixels and reaches 3 px out on each side at scale 1', () => {
    expect(endCaps({ start: 10, length: 50 }, 100, 1, 800)).toEqual({
      ends: [
        { start: 10, length: 1 },
        { start: 59, length: 1 },
      ],
      across: { start: 97, length: 7 },
    })
  })

  it('is as thick as the line and scales its reach', () => {
    expect(endCaps({ start: 20, length: 100 }, 200, 2, 1600)).toEqual({
      ends: [
        { start: 20, length: 2 },
        { start: 118, length: 2 },
      ],
      across: { start: 194, length: 14 },
    })
    expect(endCaps({ start: 20, length: 100 }, 200, 1.25, 1000).across).toEqual({
      start: 196,
      length: 9,
    })
  })

  it('stays on the monitor', () => {
    expect(endCaps({ start: 0, length: 9 }, 1, 1, 800).across).toEqual({ start: 0, length: 5 })
    expect(endCaps({ start: 0, length: 9 }, 799, 1, 800).across).toEqual({ start: 796, length: 4 })
  })

  it('does not outgrow a line shorter than its thickness', () => {
    expect(endCaps({ start: 7, length: 1 }, 50, 2, 1600).ends).toEqual([
      { start: 7, length: 1 },
      { start: 7, length: 1 },
    ])
  })
})

describe('alignedBand', () => {
  it('paints just the pixel at scale 1', () => {
    expect(alignedBand(134, 1)).toEqual({ start: 134, length: 1, index: 0 })
  })

  it('picks the right one of two pixels at scale 2', () => {
    expect(alignedBand(134, 2)).toEqual({ start: 67, length: 1, index: 0 })
    expect(alignedBand(135, 2)).toEqual({ start: 67, length: 1, index: 1 })
  })

  it.each([1.25, 1.3333333730697632, 1.5, 1.6666666269302368, 1.75])(
    'starts on a whole physical pixel and covers the pixel at scale %s',
    (scale) => {
      for (let pixel = 0; pixel < 2000; pixel++) {
        const { start, length, index } = alignedBand(pixel, scale)
        const origin = start * scale
        expect(Math.abs(origin - Math.round(origin))).toBeLessThan(1e-3)
        expect(Math.round(origin) + index).toBe(pixel)
        expect(index).toBeLessThan(Math.ceil(length * scale))
      }
    }
  )

  it('needs at most 4 logical lines at 133 %', () => {
    expect(alignedBand(134, 1.3333333730697632)).toEqual({ start: 99, length: 3, index: 2 })
  })
})

describe('alignedSpan', () => {
  it('paints exactly the pixels at scale 1', () => {
    expect(alignedSpan(100, 199, 1)).toEqual({ start: 100, length: 100, index: 0 })
  })

  it.each([1.25, 1.3333333730697632, 1.5, 1.6666666269302368, 2])(
    'starts on a whole physical pixel and covers every pixel of the span at scale %s',
    (scale) => {
      for (let first = 0; first < 300; first += 7) {
        for (const last of [first, first + 1, first + 13, first + 250]) {
          const { start, length, index } = alignedSpan(first, last, scale)
          const origin = start * scale
          expect(Math.abs(origin - Math.round(origin))).toBeLessThan(1e-3)
          expect(Math.round(origin) + index).toBe(first)
          // The texture of `length` logical lines holds floor(length × scale) physical lines.
          expect(index + last - first).toBeLessThan(Math.floor(length * scale + 1e-3))
        }
      }
    }
  )
})

describe('boxLabelPosition', () => {
  const monitor = { x: 0, y: 0, width: 1280, height: 800 }

  it('centers the label in a box with room for it', () => {
    expect(boxLabelPosition({ x: 100, y: 100, width: 200, height: 50 }, 80, 20, monitor)).toEqual({
      x: 160,
      y: 115,
    })
  })

  it('centers the label under a box that is too small', () => {
    expect(boxLabelPosition({ x: 100, y: 100, width: 200, height: 30 }, 80, 20, monitor)).toEqual({
      x: 160,
      y: 136,
    })
    expect(boxLabelPosition({ x: 100, y: 100, width: 90, height: 50 }, 80, 20, monitor)).toEqual({
      x: 105,
      y: 156,
    })
  })

  it('moves the label above a small box at the bottom of the monitor', () => {
    expect(boxLabelPosition({ x: 100, y: 770, width: 200, height: 20 }, 80, 20, monitor)).toEqual({
      x: 160,
      y: 744,
    })
  })

  it('keeps the label inside the monitor', () => {
    expect(boxLabelPosition({ x: 0, y: 0, width: 20, height: 800 }, 80, 20, monitor)).toEqual({
      x: 0,
      y: 0,
    })
  })
})

describe('labelOffset', () => {
  it('places the label after the pointer when it fits', () => {
    expect(labelOffset(100, 50, 1280)).toBe(116)
  })

  it('places the label before the pointer near the far edge', () => {
    expect(labelOffset(1260, 50, 1280)).toBe(1194)
  })

  it('never places the label before the start of the monitor', () => {
    expect(labelOffset(20, 50, 60)).toBe(0)
  })
})

describe('lines from images', () => {
  // A 2 × 3 RGBA image with 4 bytes of padding at the end of each row.
  const rowstride = 12
  const image = {
    width: 2,
    height: 3,
    rowstride,
    pixels: Uint8Array.from({ length: rowstride * 3 }, (_, index) => index),
  }

  it('reads a row without padding', () => {
    expect([...rowOf(image, 0)]).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect([...rowOf(image, 2)]).toEqual([24, 25, 26, 27, 28, 29, 30, 31])
  })

  it('reads a column as a packed strip', () => {
    expect([...columnOf(image, 0)]).toEqual([0, 1, 2, 3, 12, 13, 14, 15, 24, 25, 26, 27])
    expect([...columnOf(image, 1)]).toEqual([4, 5, 6, 7, 16, 17, 18, 19, 28, 29, 30, 31])
  })
})
