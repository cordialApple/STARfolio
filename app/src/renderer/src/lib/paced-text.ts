import { useEffect, useState } from 'react'

export const CONVERSATION_CHARS_PER_SECOND = 14

export function pacedLength(
  elapsedMs: number,
  totalLength: number,
  charsPerSecond: number = CONVERSATION_CHARS_PER_SECOND
): number {
  const revealed = Math.floor((elapsedMs * charsPerSecond) / 1000)
  if (!(revealed > 0)) return 0
  return Math.min(totalLength, revealed)
}

const TICK_MS = 50

export function usePacedText(
  text: string,
  enabled: boolean,
  charsPerSecond: number = CONVERSATION_CHARS_PER_SECOND
): string {
  const [state, setState] = useState({ text, count: 0 })
  if (state.text !== text) {
    setState({ text, count: text.startsWith(state.text) ? state.count : 0 })
  }
  const done = state.count >= text.length

  useEffect(() => {
    if (!enabled || done) return
    let last = Date.now()
    const timer = setInterval(() => {
      const now = Date.now()
      const dt = now - last
      last = now
      setState((s) => ({
        ...s,
        count: Math.min(s.text.length, s.count + (dt * charsPerSecond) / 1000)
      }))
    }, TICK_MS)
    return () => clearInterval(timer)
  }, [enabled, done, charsPerSecond])

  if (!enabled) return text
  return text.slice(0, Math.floor(Math.min(state.count, text.length)))
}
