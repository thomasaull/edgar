import { describe, expect, it } from 'vitest'

import { LEVELS, levelById, nextLevel, stepLevel } from './tolerance.js'

const [zero, low, medium, high] = LEVELS

describe('levelById', () => {
  it('finds a stored level', () => {
    expect(levelById('high')).toBe(high)
  })

  it('falls back to Medium for an unknown id', () => {
    expect(levelById('extreme')).toBe(medium)
  })
})

describe('stepLevel', () => {
  it('steps up and down', () => {
    expect(stepLevel(low!, 1)).toBe(medium)
    expect(stepLevel(medium!, -1)).toBe(low)
  })

  it('stops at both ends', () => {
    expect(stepLevel(zero!, -1)).toBe(zero)
    expect(stepLevel(high!, 1)).toBe(high)
  })
})

describe('nextLevel', () => {
  it('cycles through all levels and starts again at Zero', () => {
    expect([zero, low, medium, high].map((level) => nextLevel(level!))).toEqual([
      low,
      medium,
      high,
      zero,
    ])
  })
})
