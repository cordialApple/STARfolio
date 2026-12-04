import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CONVERSATION_RATE, speak, stopSpeaking, ttsAvailable } from './tts'

class FakeUtterance {
  text: string
  rate = 0
  pitch = 0
  onstart: (() => void) | null = null
  onend: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(text: string) {
    this.text = text
  }
}

interface FakeSynth {
  speaking: boolean
  spoken: FakeUtterance[]
  cancel: ReturnType<typeof vi.fn>
  speak: ReturnType<typeof vi.fn>
  pause: ReturnType<typeof vi.fn>
  resume: ReturnType<typeof vi.fn>
}

function makeSynth(): FakeSynth {
  const synth: FakeSynth = {
    speaking: false,
    spoken: [],
    cancel: vi.fn(),
    speak: vi.fn((u: FakeUtterance) => {
      synth.spoken.push(u)
    }),
    pause: vi.fn(),
    resume: vi.fn()
  }
  return synth
}

const g = globalThis as Record<string, unknown>

describe('tts', () => {
  let synth: FakeSynth

  beforeEach(() => {
    vi.useFakeTimers()
    synth = makeSynth()
    g.window = { speechSynthesis: synth }
    g.SpeechSynthesisUtterance = FakeUtterance
  })

  afterEach(() => {
    stopSpeaking()
    vi.useRealTimers()
    delete g.window
    delete g.SpeechSynthesisUtterance
  })

  it('exports the conversational rate', () => {
    expect(CONVERSATION_RATE).toBe(0.9)
  })

  it('speaks at rate 1 by default', () => {
    speak('hello there')
    expect(synth.spoken).toHaveLength(1)
    expect(synth.spoken[0].text).toBe('hello there')
    expect(synth.spoken[0].rate).toBe(1)
  })

  it('applies a passed rate', () => {
    speak('hello there', { rate: CONVERSATION_RATE })
    expect(synth.spoken[0].rate).toBe(0.9)
  })

  it('cancels in-flight speech before speaking', () => {
    speak('one')
    expect(synth.cancel).toHaveBeenCalledTimes(1)
    expect(synth.cancel.mock.invocationCallOrder[0]).toBeLessThan(synth.speak.mock.invocationCallOrder[0])
  })

  it('fires onStart when the utterance starts', () => {
    const onStart = vi.fn()
    speak('hello', { onStart })
    expect(onStart).not.toHaveBeenCalled()
    synth.spoken[0].onstart?.()
    expect(onStart).toHaveBeenCalledTimes(1)
  })

  it('fires onEnd when the utterance ends', () => {
    const onEnd = vi.fn()
    speak('hello', { onEnd })
    expect(onEnd).not.toHaveBeenCalled()
    synth.spoken[0].onend?.()
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('fires onEnd exactly once when error is followed by end', () => {
    const onEnd = vi.fn()
    speak('hello', { onEnd })
    synth.spoken[0].onerror?.()
    synth.spoken[0].onend?.()
    synth.spoken[0].onerror?.()
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('fires onEnd on error alone', () => {
    const onEnd = vi.fn()
    speak('hello', { onEnd })
    synth.spoken[0].onerror?.()
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('calls onEnd immediately when TTS is unavailable', () => {
    g.window = {}
    const onEnd = vi.fn()
    const onStart = vi.fn()
    speak('hello', { onEnd, onStart })
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onStart).not.toHaveBeenCalled()
    expect(synth.speak).not.toHaveBeenCalled()
  })

  it('calls onEnd immediately when window is undefined', () => {
    delete g.window
    const onEnd = vi.fn()
    speak('hello', { onEnd })
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(ttsAvailable()).toBe(false)
  })

  it('calls onEnd immediately for blank text without speaking', () => {
    const onEnd = vi.fn()
    speak('   ', { onEnd })
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(synth.speak).not.toHaveBeenCalled()
  })

  it('does not throw without options', () => {
    g.window = {}
    expect(() => speak('')).not.toThrow()
  })

  it('keeps the utterance alive with pause/resume while speaking', () => {
    speak('a long question')
    synth.spoken[0].onstart?.()
    synth.speaking = true
    vi.advanceTimersByTime(14000)
    expect(synth.pause).toHaveBeenCalledTimes(1)
    expect(synth.resume).toHaveBeenCalledTimes(1)
  })

  it('stops the keep-alive after the utterance ends', () => {
    speak('a long question')
    synth.spoken[0].onstart?.()
    synth.speaking = true
    synth.spoken[0].onend?.()
    vi.advanceTimersByTime(60000)
    expect(synth.pause).not.toHaveBeenCalled()
  })

  it('stopSpeaking cancels and clears the keep-alive', () => {
    speak('a long question')
    synth.spoken[0].onstart?.()
    synth.speaking = true
    synth.cancel.mockClear()
    stopSpeaking()
    expect(synth.cancel).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(60000)
    expect(synth.pause).not.toHaveBeenCalled()
  })
})
