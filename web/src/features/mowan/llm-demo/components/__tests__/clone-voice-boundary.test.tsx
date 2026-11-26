import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useDemoStore } from '../../store'
import { CloneVoiceDialog } from '../CloneVoiceDialog'

const renderDialog = () => {
  useDemoStore.setState({ language: 'zhCN' })
  return render(
    <CloneVoiceDialog
      open
      onOpenChange={() => undefined}
      onCreated={() => undefined}
    />
  )
}

const sourceInput = () => {
  const inputs = document.querySelectorAll('input[type=file]')
  const input = inputs[0]
  if (!input) throw new Error('Expected source file input')
  return input
}

describe('clone voice upload boundary', () => {
  const audioSpy = vi.fn()
  const createObjectURL = vi.fn(() => 'blob:test')
  const originalCreateObjectURL = URL.createObjectURL

  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
    audioSpy.mockClear()
    createObjectURL.mockClear()
    vi.stubGlobal(
      'Audio',
      class {
        preload = ''
        src = ''
        duration = 0
        onloadedmetadata = null
        onerror = null

        constructor() {
          audioSpy()
        }
      }
    )
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURL,
    })
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    if (originalCreateObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        value: originalCreateObjectURL,
      })
    }
    localStorage.clear()
  })

  it('rejects an oversized valid WAV synchronously without reading audio metadata', () => {
    renderDialog()
    const input = sourceInput()
    const file = new File(['x'], 'over.wav', { type: 'audio/wav' })
    Object.defineProperty(file, 'size', { value: 20 * 1024 * 1024 + 1 })
    fireEvent.change(input, { target: { files: [file] } })

    expect(screen.getByText(/音频不得超过 20MB。/)).toBeInTheDocument()
    expect(audioSpy).not.toHaveBeenCalled()
    expect(createObjectURL).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /创建音色/ })).toBeDisabled()
  })

  it('rejects an unsupported extension synchronously without reading audio metadata', () => {
    renderDialog()
    const input = sourceInput()
    fireEvent.change(input, {
      target: {
        files: [new File(['x'], 'payload.bin', { type: 'audio/wav' })],
      },
    })

    expect(screen.getByText(/仅支持 mp3 \/ m4a \/ wav。/)).toBeInTheDocument()
    expect(audioSpy).not.toHaveBeenCalled()
    expect(createObjectURL).not.toHaveBeenCalled()
  })
})
