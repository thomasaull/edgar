import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createMeasurementQueue } from './measurements.js'

function setup() {
  const measure = vi.fn<(x: number, y: number) => Promise<void>>().mockResolvedValue(undefined)
  const fail = vi.fn<(error: unknown) => void>()
  const queue = createMeasurementQueue(Date.now, measure, fail)
  return { queue, measure, fail }
}

describe('measurement scheduling', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts on the next turn after opening or idling, without polling', async () => {
    const { queue, measure } = setup()
    queue.request(1, 2)
    await vi.advanceTimersByTimeAsync(0)
    expect(measure).toHaveBeenCalledWith(1, 2)
    expect(vi.getTimerCount()).toBe(0)
    await vi.advanceTimersByTimeAsync(100)
    queue.request(3, 4)
    await vi.advanceTimersByTimeAsync(0)
    expect(measure.mock.calls).toEqual([
      [1, 2],
      [3, 4],
    ])
  })

  it('keeps only the latest position without restarting the frame interval', async () => {
    const { queue, measure } = setup()
    queue.request(0, 0)
    await vi.advanceTimersByTimeAsync(8)
    queue.request(1, 2)
    await vi.advanceTimersByTimeAsync(8)
    queue.request(3, 4)
    expect(measure).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(measure.mock.calls).toEqual([
      [0, 0],
      [3, 4],
    ])
  })

  it('waits for a slow capture, then runs the latest request without an extra frame', async () => {
    const { queue, measure } = setup()
    const first = Promise.withResolvers<void>()
    measure.mockReturnValueOnce(first.promise)
    queue.request(0, 0)
    await vi.advanceTimersByTimeAsync(1)
    for (let i = 1; i <= 200; i++) queue.request(i, i)
    await vi.advanceTimersByTimeAsync(50)
    expect(measure).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
    first.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(measure.mock.calls).toEqual([
      [0, 0],
      [200, 200],
    ])
  })

  it('cancels the timer on close', () => {
    const { queue } = setup()
    queue.request(0, 0)
    queue.close()
    queue.request(1, 1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ignores a late failure and queued work after close', async () => {
    const { queue, measure, fail } = setup()
    const first = Promise.withResolvers<void>()
    measure.mockReturnValueOnce(first.promise)
    queue.request(0, 0)
    await vi.advanceTimersByTimeAsync(0)
    queue.request(1, 1)
    queue.close()
    first.reject(new Error('late failure'))
    await vi.runAllTimersAsync()
    expect(fail).not.toHaveBeenCalled()
    expect(measure).toHaveBeenCalledTimes(1)
  })

  it('stops and reports a capture failure while active', async () => {
    const error = new Error('capture failed')
    const { queue, measure, fail } = setup()
    measure.mockRejectedValue(error)
    queue.request(0, 0)
    await vi.advanceTimersByTimeAsync(0)
    expect(queue.closed).toBe(true)
    expect(fail).toHaveBeenCalledWith(error)
  })
})
