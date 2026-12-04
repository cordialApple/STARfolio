// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ToastProvider } from '../components'
import { InterviewView } from './InterviewView'
import { isAwaitingQuestion, newestInterviewerText } from './interview-logic'

const remoteMoshiEnabled = vi.hoisted(() => ({ value: false }))

const tts = vi.hoisted(() => ({
  available: true,
  speak: vi.fn(),
  stopSpeaking: vi.fn()
}))
const voiceCalls = vi.hoisted(() => ({ ready: [] as boolean[] }))

vi.mock('../lib/tts', () => ({
  CONVERSATION_RATE: 0.9,
  speak: tts.speak,
  stopSpeaking: tts.stopSpeaking,
  ttsAvailable: () => tts.available
}))
vi.mock('../lib/paced-text', () => ({
  CONVERSATION_CHARS_PER_SECOND: 14,
  usePacedText: (text: string) => text
}))

vi.mock('../voice/useStreamingVoice', () => ({
  useStreamingVoice: (_submit: unknown, ready: boolean) => {
    voiceCalls.ready.push(ready)
    return {
      listening: false,
      starting: false,
      partial: null,
      utteranceActive: false,
      error: null,
      start: vi.fn(),
      stop: vi.fn(),
      clearError: vi.fn()
    }
  }
}))

let root: Root
let container: HTMLDivElement
const startInterview = vi.fn(async (_input: unknown) => ({
  sessionId: 'session-1',
  utterance: 'Tell me about yourself.',
  action: { kind: 'ask_intro' },
  phase: 'intro',
  done: false,
  report: null
}))

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('React', React)
  Object.assign(HTMLElement.prototype, { scrollIntoView: vi.fn() })
  remoteMoshiEnabled.value = false
  tts.available = true
  tts.speak.mockClear()
  tts.stopSpeaking.mockClear()
  voiceCalls.ready.length = 0
  startInterview.mockClear()
  window.api = {
    prefs: {
      get: async () => ({
        voiceModel: 'base.en',
        experimentalRemoteMoshiEnabled: remoteMoshiEnabled.value
      })
    },
    voice: {
      models: async () => [],
      onModelStatus: () => vi.fn()
    },
    ai: {
      onToken: () => vi.fn(),
      onDone: () => vi.fn()
    },
    interview: {
      start: startInterview
    }
  } as unknown as typeof window.api
  container = document.createElement('div')
  document.body.append(container)
})

afterEach(async () => {
  await act(async () => root?.unmount())
  container.remove()
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  vi.unstubAllGlobals()
})

async function renderInterview(): Promise<void> {
  root = createRoot(container)
  await act(async () => {
    root.render(
      <ToastProvider>
        <InterviewView />
      </ToastProvider>
    )
  })
}

it('hides the remote Moshi interview when the experiment is disabled', async () => {
  await renderInterview()
  expect(container.textContent).not.toContain('Native duplex (remote MoshiRAG)')
})

it('shows the remote Moshi interview when the experiment is enabled', async () => {
  remoteMoshiEnabled.value = true
  await renderInterview()
  expect(container.textContent).toContain('Native duplex (remote MoshiRAG)')
})

it('sends the target JD with resume for a text interview', async () => {
  await renderInterview()
  const jd = container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Job description"]')
  expect(jd).not.toBeNull()
  await act(async () => {
    const sample = [...container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Try a sample')
    )
    sample!.click()
  })
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
      jd,
      'Own Kubernetes operations.'
    )
    jd!.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => {
    const start = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Start interview'
    )
    start!.click()
  })
  expect(startInterview).toHaveBeenCalledWith(
    expect.objectContaining({ jobDescription: 'Own Kubernetes operations.' })
  )
})

const READ_ALOUD_TOGGLE = '[aria-label="Read interviewer questions aloud"]'

async function startLive(): Promise<void> {
  await renderInterview()
  await act(async () => {
    const sample = [...container.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Try a sample')
    )
    sample!.click()
  })
  await act(async () => {
    const start = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Start interview'
    )
    start!.click()
  })
}

it('shows the read aloud toggle in the live stage and speaks the opening', async () => {
  await startLive()
  expect(container.querySelector(READ_ALOUD_TOGGLE)).not.toBeNull()
  expect(tts.speak).toHaveBeenCalledWith(
    'Tell me about yourself.',
    expect.objectContaining({ rate: 0.9 })
  )
})

it('blocks the open mic while the interviewer voice speaks', async () => {
  await startLive()
  expect(voiceCalls.ready.at(-1)).toBe(false)
  await act(async () => {
    tts.speak.mock.calls[0][1].onEnd()
  })
  expect(voiceCalls.ready.at(-1)).toBe(true)
})

it('hides the toggle and skips speech when TTS is unavailable', async () => {
  tts.available = false
  await startLive()
  expect(container.querySelector(READ_ALOUD_TOGGLE)).toBeNull()
  expect(tts.speak).not.toHaveBeenCalled()
})

it('stops speaking when the toggle is turned off', async () => {
  await startLive()
  tts.stopSpeaking.mockClear()
  await act(async () => {
    container.querySelector<HTMLElement>(READ_ALOUD_TOGGLE)!.click()
  })
  expect(tts.stopSpeaking).toHaveBeenCalled()
})

it('stops speaking on unmount', async () => {
  await startLive()
  tts.stopSpeaking.mockClear()
  await act(async () => root.unmount())
  expect(tts.stopSpeaking).toHaveBeenCalled()
  root = createRoot(container)
})

it('picks the newest interviewer text per read-aloud mode', () => {
  const turns = [
    { role: 'interviewer' as const, text: 'Q1' },
    { role: 'candidate' as const, text: 'A1' }
  ]
  expect(newestInterviewerText(turns, 'Q2 par', false)).toBe('Q2 par')
  expect(newestInterviewerText(turns, 'Q2 par', true)).toBe('Q1')
  expect(newestInterviewerText(turns, null, false)).toBe('Q1')
  expect(newestInterviewerText([], null, true)).toBe('')
})

it('keeps the thinking indicator through streaming only when reading aloud', () => {
  const turns = [{ role: 'candidate' as const, text: 'A1' }]
  expect(isAwaitingQuestion(true, 'Q', turns, true)).toBe(true)
  expect(isAwaitingQuestion(true, 'Q', turns, false)).toBe(false)
  expect(isAwaitingQuestion(true, null, turns, false)).toBe(true)
  expect(isAwaitingQuestion(false, null, turns, true)).toBe(false)
})
