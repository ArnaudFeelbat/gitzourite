import { useEffect, useState } from "react"

/**
 * Whether something `running` has run for `delayMs` already: false at
 * once when it stops, and again from the start when it runs anew. The
 * delay is a timer, which is why an effect holds it.
 */
export function useShownAfterDelay(running: boolean, delayMs: number): boolean {
  const [late, setLate] = useState(false)

  useEffect(() => {
    if (!running) {
      return undefined
    }
    const timer = setTimeout(() => {
      setLate(true)
    }, delayMs)
    return () => {
      clearTimeout(timer)
      setLate(false)
    }
  }, [running, delayMs])

  // Read with `running`, so it is false on the very render it stops.
  return running && late
}
