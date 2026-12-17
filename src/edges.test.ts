import { describe, expect, it } from 'vitest'

import { clipRun, scanStrip, sidesAcross, sidesDown } from './edges.js'

function grays(...levels: number[]): Uint8Array {
  return new Uint8Array(levels.flatMap((level) => [level, level, level, 255]))
}

describe('scanStrip', () => {
  it('counts both endpoints but not the first different pixel on either side', () => {
    expect(scanStrip(grays(80, 0, 80, 80, 80, 80, 255, 80), 3)).toEqual({ start: 2, length: 4 })
  })

  it('measures a single pixel between two edges', () => {
    expect(scanStrip(grays(0, 255, 0), 1)).toEqual({ start: 1, length: 1 })
    expect(scanStrip(grays(10), 0)).toEqual({ start: 0, length: 1 })
  })

  it('uses the entire strip if there is no edge, even from a corner', () => {
    const pixels = grays(42, 42, 42)
    expect(scanStrip(pixels, 0)).toEqual({ start: 0, length: 3 })
    expect(scanStrip(pixels, 2)).toEqual({ start: 0, length: 3 })
  })

  it('includes the tolerance boundary but stops a gradual change from drifting', () => {
    expect(scanStrip(grays(87, 88, 95, 100, 106, 112, 113), 3)).toEqual({ start: 1, length: 5 })
    expect(scanStrip(grays(88, 100, 112), 1, 0)).toEqual({ start: 1, length: 1 })
  })

  it('detects changes in individual color channels and ignores alpha', () => {
    const pixels = new Uint8Array([0, 130, 0, 255, 255, 0, 0, 255, 255, 0, 0, 0, 255, 0, 13, 255])
    expect(scanStrip(pixels, 1)).toEqual({ start: 1, length: 2 })
  })

  it('rejects partial pixels and invalid positions', () => {
    expect(() => scanStrip(new Uint8Array(3), 0)).toThrow(RangeError)
    expect(() => scanStrip(grays(0), 1)).toThrow(RangeError)
    expect(() => scanStrip(grays(0), -1)).toThrow(RangeError)
  })
})

describe('clipRun', () => {
  const run = { start: 0, length: 1000 }

  it('stops at the near side of a box beside the pointer', () => {
    expect(clipRun(run, 50, [100, 300])).toEqual({ start: 0, length: 100 })
    expect(clipRun(run, 400, [100, 300])).toEqual({ start: 300, length: 700 })
  })

  it('keeps the run inside a box around the pointer', () => {
    expect(clipRun(run, 150, [100, 300])).toEqual({ start: 100, length: 200 })
  })

  it('uses the nearest side when several boxes are crossed', () => {
    expect(clipRun(run, 500, [100, 200, 600, 700, 800, 900])).toEqual({ start: 200, length: 400 })
  })

  it('keeps a content edge that comes first', () => {
    expect(clipRun({ start: 20, length: 30 }, 30, [10, 100])).toEqual({ start: 20, length: 30 })
  })

  it('handles a side right at the pointer', () => {
    expect(clipRun(run, 100, [100])).toEqual({ start: 100, length: 900 })
    expect(clipRun(run, 99, [100])).toEqual({ start: 0, length: 100 })
  })
})

describe('box sides', () => {
  const boxes = [
    { x: 100, y: 50, width: 200, height: 20 },
    { x: 500, y: 60, width: 10, height: 100 },
  ]

  it('finds the sides that a row crosses', () => {
    expect(sidesAcross(boxes, 49)).toEqual([])
    expect(sidesAcross(boxes, 50)).toEqual([100, 300])
    expect(sidesAcross(boxes, 65)).toEqual([100, 300, 500, 510])
    expect(sidesAcross(boxes, 70)).toEqual([500, 510])
  })

  it('finds the sides that a column crosses', () => {
    expect(sidesDown(boxes, 299)).toEqual([50, 70])
    expect(sidesDown(boxes, 300)).toEqual([])
    expect(sidesDown(boxes, 505)).toEqual([60, 160])
  })
})
