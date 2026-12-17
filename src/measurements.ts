// Limit capture starts, not pointer events. A slow capture counts toward the next interval.
const FRAME_MS = 1000 / 60

export function createMeasurementQueue(
  now: () => number,
  measure: (x: number, y: number) => Promise<void>,
  onError: (error: unknown) => void
) {
  let pending: [number, number] | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let nextStart = 0
  let busy = false
  let closed = false

  function schedule(): void {
    if (!pending || busy || timer !== undefined) return
    // Even the first paint runs outside the input handler, on the next main loop turn.
    const delay = Math.max(0, Math.ceil(nextStart - now()))
    timer = setTimeout(() => {
      timer = undefined
      void run()
    }, delay)
  }

  async function run(): Promise<void> {
    if (!pending) return
    const position = pending
    pending = undefined
    busy = true
    nextStart = now() + FRAME_MS
    try {
      await measure(...position)
    } catch (error) {
      if (!closed) {
        close()
        onError(error)
      }
      return
    }
    busy = false
    schedule()
  }

  function close(): void {
    closed = true
    pending = undefined
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }

  function request(x: number, y: number): void {
    if (closed) return
    pending = [x, y]
    schedule()
  }

  return {
    request,
    close,
    get closed() {
      return closed
    },
  }
}
