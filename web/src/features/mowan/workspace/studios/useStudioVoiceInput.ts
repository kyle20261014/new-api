/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { handleServerError } from '@/lib/handle-server-error'

import { transcribeWorkspaceAudio } from '../chat/api'

const HOLD_DELAY_MS = 450
const DRAG_CANCEL_PX = 8

export interface UseStudioVoiceInputOptions {
  disabled?: boolean
  onTranscribed: (text: string) => void
}

export interface UseStudioVoiceInputResult {
  recording: boolean
  transcribing: boolean
  recordSeconds: number
  cancelRecording: () => void
  stopAndTranscribe: () => void
  micButtonProps: {
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void
    onPointerUp: () => void
    onPointerLeave: () => void
    onPointerCancel: () => void
    onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => void
    onKeyUp: (event: React.KeyboardEvent<HTMLButtonElement>) => void
  }
  shellProps: {
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void
    onPointerUp: () => void
    onPointerCancel: () => void
    onPointerLeave: () => void
  }
}

/**
 * Shared press-and-hold voice-to-text hook for Image, Video, and Audio studios (W-53).
 * Reuses `/api/mowan/workspace/audio/transcriptions` with:
 * - Long-press on shell (cancels on >8px pointer move so text drag selection never misfires)
 * - Direct press-and-hold on Mic button (pointer leave or Esc cancels without sending)
 * - Explicit Toast feedback for unsupported browsers, permission denial, and silent/empty recordings
 */
export function useStudioVoiceInput(
  options: UseStudioVoiceInputOptions
): UseStudioVoiceInputResult {
  const { t } = useTranslation()
  const [recording, setRecording] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [recordSeconds, setRecordSeconds] = useState(0)

  const onTranscribedRef = useRef(options.onTranscribed)
  onTranscribedRef.current = options.onTranscribed

  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const holdTimerRef = useRef<number | null>(null)
  const secondsTimerRef = useRef<number | null>(null)
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null)
  const cancelledRef = useRef(false)
  const intentRef = useRef<'idle' | 'holding' | 'released' | 'cancelled'>(
    'idle'
  )
  const sessionSeqRef = useRef(0)

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current)
      holdTimerRef.current = null
    }
    pointerStartRef.current = null
  }, [])

  const stopTracks = useCallback(() => {
    if (secondsTimerRef.current !== null) {
      window.clearInterval(secondsTimerRef.current)
      secondsTimerRef.current = null
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop()
      }
      streamRef.current = null
    }
  }, [])

  const cancelRecording = useCallback(() => {
    clearHoldTimer()
    const wasActive = intentRef.current === 'holding' || recording
    intentRef.current = 'cancelled'
    cancelledRef.current = true
    sessionSeqRef.current += 1
    setRecording(false)
    setRecordSeconds(0)
    try {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop()
      } else {
        stopTracks()
      }
    } catch {
      stopTracks()
    }
    if (wasActive) {
      toast.info(
        t('workspace.studios.voiceCancelledToast', {
          defaultValue: 'Voice input cancelled',
        })
      )
    }
  }, [clearHoldTimer, recording, stopTracks, t])

  const stopAndTranscribe = useCallback(() => {
    clearHoldTimer()
    if (intentRef.current !== 'holding' && !recording) {
      return
    }
    intentRef.current = 'released'
    cancelledRef.current = false
    setRecording(false)
    try {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop()
      } else {
        stopTracks()
        intentRef.current = 'idle'
      }
    } catch {
      stopTracks()
      intentRef.current = 'idle'
    }
  }, [clearHoldTimer, recording, stopTracks])

  const startRecording = useCallback(async () => {
    if (
      options.disabled ||
      recording ||
      transcribing ||
      intentRef.current === 'holding'
    ) {
      return
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      toast.error(t('workspace.chat.voiceUnsupported'))
      return
    }

    const sessionId = ++sessionSeqRef.current
    intentRef.current = 'holding'
    cancelledRef.current = false

    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      })
      if (
        sessionSeqRef.current !== sessionId ||
        intentRef.current !== 'holding'
      ) {
        for (const track of mediaStream.getTracks()) {
          track.stop()
        }
        if (sessionSeqRef.current === sessionId) {
          intentRef.current = 'idle'
        }
        return
      }

      streamRef.current = mediaStream
      chunksRef.current = []
      const recorder = new MediaRecorder(mediaStream)
      recorderRef.current = recorder

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data)
        }
      }

      recorder.onstop = () => {
        const wasCancelled = cancelledRef.current
        const mimeType = recorder.mimeType || 'audio/webm'
        const blob = new Blob(chunksRef.current, { type: mimeType })
        chunksRef.current = []
        stopTracks()
        setRecordSeconds(0)
        intentRef.current = 'idle'

        if (wasCancelled) return
        if (blob.size === 0) {
          toast.info(
            t('workspace.studios.voiceEmptyToast', {
              defaultValue: 'No speech detected, please try again',
            })
          )
          return
        }

        setTranscribing(true)
        let ext = '.webm'
        if (mimeType.includes('wav')) ext = '.wav'
        else if (mimeType.includes('ogg')) ext = '.ogg'

        void transcribeWorkspaceAudio(blob, `studio-voice${ext}`)
          .then((res) => {
            const text = res.text?.trim()
            if (text) {
              onTranscribedRef.current(text)
            } else {
              toast.info(
                t('workspace.studios.voiceEmptyToast', {
                  defaultValue: 'No speech detected, please try again',
                })
              )
            }
          })
          .catch((err) => handleServerError(err))
          .finally(() => setTranscribing(false))
      }

      recorder.start()
      setRecording(true)
      setRecordSeconds(0)
      secondsTimerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1)
      }, 1000)
    } catch (err) {
      if (sessionSeqRef.current === sessionId) {
        intentRef.current = 'idle'
      }
      stopTracks()
      handleServerError(err, t('workspace.chat.voicePermissionDenied'))
    }
  }, [options.disabled, recording, stopTracks, t, transcribing])

  useEffect(() => {
    if (!recording && intentRef.current !== 'holding') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        cancelRecording()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [cancelRecording, recording])

  useEffect(() => {
    return () => {
      clearHoldTimer()
      sessionSeqRef.current += 1
      intentRef.current = 'cancelled'
      stopTracks()
    }
  }, [clearHoldTimer, stopTracks])

  const micButtonProps = {
    onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0 || options.disabled || transcribing) return
      event.preventDefault()
      void startRecording()
    },
    onPointerUp: () => {
      stopAndTranscribe()
    },
    onPointerLeave: () => {
      if (recording || intentRef.current === 'holding') {
        cancelRecording()
      }
    },
    onPointerCancel: () => {
      cancelRecording()
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (
        (event.key === ' ' || event.key === 'Enter') &&
        !event.repeat &&
        !recording &&
        !options.disabled &&
        !transcribing
      ) {
        event.preventDefault()
        void startRecording()
      } else if (event.key === 'Escape' && recording) {
        event.preventDefault()
        cancelRecording()
      }
    },
    onKeyUp: (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if ((event.key === ' ' || event.key === 'Enter') && recording) {
        event.preventDefault()
        stopAndTranscribe()
      }
    },
  }

  const shellProps = {
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0 || options.disabled || recording || transcribing) {
        return
      }
      // Only trigger long-press from the textarea / shell itself, not inner buttons
      const target = event.target as HTMLElement | null
      if (target?.closest('button, a, input, select')) return
      clearHoldTimer()
      pointerStartRef.current = { x: event.clientX, y: event.clientY }
      holdTimerRef.current = window.setTimeout(() => {
        holdTimerRef.current = null
        pointerStartRef.current = null
        void startRecording()
      }, HOLD_DELAY_MS)
    },
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
      const start = pointerStartRef.current
      if (!start) return
      const dx = Math.abs(event.clientX - start.x)
      const dy = Math.abs(event.clientY - start.y)
      if (dx > DRAG_CANCEL_PX || dy > DRAG_CANCEL_PX) {
        clearHoldTimer()
      }
    },
    onPointerUp: () => {
      if (recording || intentRef.current === 'holding') {
        stopAndTranscribe()
      } else {
        clearHoldTimer()
      }
    },
    onPointerCancel: () => {
      if (recording || intentRef.current === 'holding') {
        cancelRecording()
      } else {
        clearHoldTimer()
      }
    },
    onPointerLeave: () => {
      if (recording || intentRef.current === 'holding') {
        cancelRecording()
      } else {
        clearHoldTimer()
      }
    },
  }

  return {
    recording,
    transcribing,
    recordSeconds,
    cancelRecording,
    stopAndTranscribe,
    micButtonProps,
    shellProps,
  }
}
