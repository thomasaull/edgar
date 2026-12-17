// Tolerance: how much a pixel may differ from the pointer pixel, per color channel, and still
// belong to the same surface. The values are a first guess; issue #1
// tracks a settings window for them.

export interface ToleranceLevel {
  /** Stored in GSettings. */
  id: string
  name: string
  value: number
}

export const LEVELS: readonly ToleranceLevel[] = [
  { id: 'zero', name: 'Zero', value: 0 },
  { id: 'low', name: 'Low', value: 12 },
  { id: 'medium', name: 'Medium', value: 24 },
  { id: 'high', name: 'High', value: 48 },
]

// Medium, the default in the GSettings schema.
const FALLBACK = LEVELS[2]!

export function levelById(id: string): ToleranceLevel {
  return LEVELS.find((level) => level.id === id) ?? FALLBACK
}

/** One level up or down. Stops at Zero and High. */
export function stepLevel(level: ToleranceLevel, step: 1 | -1): ToleranceLevel {
  const index = Math.min(LEVELS.length - 1, Math.max(0, LEVELS.indexOf(level) + step))
  return LEVELS[index]!
}

/** The next level. After High comes Zero. */
export function nextLevel(level: ToleranceLevel): ToleranceLevel {
  return LEVELS[(LEVELS.indexOf(level) + 1) % LEVELS.length]!
}
