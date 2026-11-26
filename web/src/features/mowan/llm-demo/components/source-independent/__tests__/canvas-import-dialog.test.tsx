import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { translate } from '../../../i18n/messages'
import {
  SOURCE_CANVAS_IMPORT_MESSAGES,
  type CanvasImportMessageKey,
} from '../../../i18n/source-canvas-import-messages'
import { useDemoStore } from '../../../store'
import {
  CanvasImportDialog,
  type CanvasImportDialogProps,
} from '../canvas-import-dialog'

const original = useDemoStore.getState()
const label = (name: CanvasImportMessageKey) =>
  translate(name, useDemoStore.getState().language)
const source = (
  name:
    | 'importCanvas'
    | 'import'
    | 'importTabTemplate'
    | 'importTabMine'
    | 'importCode'
    | 'enterImportCode'
    | 'close'
    | 'noImportTemplates'
    | 'noOtherCanvases'
) => label(`agent.canvas.huaBu.huaBu.${name}`)
const imported = vi.fn()
const base: CanvasImportDialogProps = {
  open: true,
  ownerKey: 'agent:canvas:run:epoch',
  onOpenChange: vi.fn(),
  onImport: imported,
}
const confirm = () =>
  screen.getByRole('button', { name: source('import') }) as HTMLButtonElement
beforeEach(() => {
  imported.mockClear()
  vi.mocked(base.onOpenChange).mockClear()
  useDemoStore.setState({ language: 'en' })
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  })
})
afterEach(() => {
  cleanup()
  useDemoStore.setState(original)
  vi.restoreAllMocks()
})

function Interactive() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type='button' onClick={() => setOpen(true)}>
        Open local import
      </button>
      <CanvasImportDialog {...base} open={open} onOpenChange={setOpen} />
    </>
  )
}
function requiredElement(value: Element | null): Element {
  if (!value) throw new Error('Expected the actual focused element or backdrop')
  return value
}

describe('Source import dialog controls, local-only boundary and independent owner scope', () => {
  it('preserves the Source template empty state without duplicate local examples and imports a known owned canvas once', () => {
    const view = render(<CanvasImportDialog {...base} />)
    expect(screen.getByRole('dialog').getAttribute('data-v-1cfb9bf1')).toBe('')
    expect(screen.getAllByRole('tab')).toHaveLength(3)
    expect(screen.getByText(source('noImportTemplates'))).toBeTruthy()
    expect(document.querySelector('.canvas-import-local-examples')).toBeNull()
    expect(document.querySelectorAll('.dr-list')).toHaveLength(0)
    expect(confirm().disabled).toBe(true)
    view.rerender(
      <CanvasImportDialog
        {...base}
        initialTab='mine'
        mine={[{ id: 'owned', name: 'Known owned canvas' }]}
      />
    )
    const sample = screen.getByRole('button', { name: 'Known owned canvas' })
    fireEvent.click(sample)
    expect(sample.getAttribute('aria-pressed')).toBe('true')
    expect(confirm().disabled).toBe(false)
    fireEvent.click(sample)
    expect(sample.getAttribute('aria-pressed')).toBe('false')
    expect(confirm().disabled).toBe(true)
    fireEvent.click(sample)
    fireEvent.click(confirm())
    fireEvent.click(confirm())
    expect(imported).toHaveBeenCalledTimes(1)
    const request = imported.mock.calls[0][0]
    expect(request).toEqual({ kind: 'mine', id: 'owned' })
    expect(base.onOpenChange).toHaveBeenCalledWith(false)
  })

  it('filters the current canvas, clears selection on tab/owner change, and rejects removed or pending selections', () => {
    const mine = [
      { id: 'current', name: 'Current canvas' },
      { id: 'other', name: 'Other local canvas', updatedAt: 'local timestamp' },
    ]
    const view = render(
      <CanvasImportDialog
        {...base}
        currentCanvasId='current'
        mine={mine}
        initialTab='mine'
      />
    )
    expect(screen.queryByRole('button', { name: 'Current canvas' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Other local canvas/ }))
    expect(confirm().disabled).toBe(false)
    view.rerender(
      <CanvasImportDialog
        {...base}
        currentCanvasId='current'
        mine={[]}
        initialTab='mine'
      />
    )
    expect(confirm().disabled).toBe(true)
    fireEvent.click(confirm())
    expect(imported).toHaveBeenCalledTimes(0)
    expect(screen.getByText(source('noOtherCanvases'))).toBeTruthy()
    view.rerender(
      <CanvasImportDialog
        {...base}
        currentCanvasId='current'
        mine={mine}
        initialTab='mine'
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Other local canvas/ }))
    view.rerender(
      <CanvasImportDialog
        {...base}
        currentCanvasId='current'
        mine={mine}
        initialTab='mine'
        disabled
      />
    )
    fireEvent.click(confirm())
    expect(imported).toHaveBeenCalledTimes(0)
    view.rerender(
      <CanvasImportDialog
        {...base}
        ownerKey='agent:canvas:other-run:epoch'
        currentCanvasId='current'
        mine={mine}
        initialTab='mine'
      />
    )
    expect(confirm().disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /Other local canvas/ }))
    fireEvent.click(
      screen.getByRole('tab', { name: source('importTabTemplate') })
    )
    fireEvent.click(screen.getByRole('tab', { name: source('importTabMine') }))
    expect(confirm().disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /Other local canvas/ }))
    fireEvent.click(confirm())
    expect(imported).toHaveBeenLastCalledWith({ kind: 'mine', id: 'other' })
  })

  it('uses Source trim-32 validation without redeeming a code, calling APIs or accepting local JSON as a sharing code', () => {
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('Network is forbidden for this local leaf'))
    const view = render(<CanvasImportDialog {...base} initialTab='code' />)
    const input = screen.getByRole('textbox', {
      name: source('enterImportCode'),
    }) as HTMLInputElement
    expect(input.maxLength).toBe(32)
    for (const invalid of [
      '',
      'x'.repeat(31),
      'x'.repeat(33),
      ' '.repeat(32),
      '{"nodes":[]}',
    ]) {
      fireEvent.change(input, { target: { value: invalid } })
      expect(confirm().disabled).toBe(true)
    }
    fireEvent.change(input, { target: { value: 'x'.repeat(32) } })
    expect(confirm().disabled).toBe(false)
    fireEvent.click(confirm())
    expect(screen.getByRole('alert').textContent).toBe(
      label('sourceCanvasImport.codeUnavailable')
    )
    expect(imported).toHaveBeenCalledTimes(0)
    expect(fetch).toHaveBeenCalledTimes(0)
    expect(base.onOpenChange).toHaveBeenCalledTimes(0)
    fireEvent.change(input, { target: { value: ` ${'x'.repeat(32)} ` } })
    expect(confirm().disabled).toBe(false) // Programmatic boundary: Source validity is trim().length, not a regex.
    expect(screen.queryByRole('alert')).toBeNull()
    view.rerender(
      <CanvasImportDialog
        {...base}
        ownerKey='next-canvas:run:epoch'
        initialTab='code'
      />
    )
    expect(
      (
        screen.getByRole('textbox', {
          name: source('enterImportCode'),
        }) as HTMLInputElement
      ).value
    ).toBe('')
    expect(confirm().disabled).toBe(true)
  })

  it('supports real Base UI Escape/cancel/close and roving tab keyboard selection without importing', async () => {
    render(<Interactive />)
    fireEvent.click(screen.getByRole('button', { name: 'Open local import' }))
    const templateTab = screen.getByRole('tab', {
      name: source('importTabTemplate'),
    })
    await act(async () => {
      templateTab.focus()
    })
    fireEvent.keyDown(templateTab, { key: 'ArrowRight' })
    expect(
      screen
        .getByRole('tab', { name: source('importTabMine') })
        .getAttribute('aria-selected')
    ).toBe('true')
    fireEvent.keyDown(requiredElement(document.activeElement), { key: 'End' })
    expect(
      screen
        .getByRole('tab', { name: source('importCode') })
        .getAttribute('aria-selected')
    ).toBe('true')
    fireEvent.keyDown(requiredElement(document.activeElement), {
      key: 'Escape',
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Open local import' }))
    fireEvent.click(
      screen.getByRole('button', { name: translate('common.cancel', 'en') })
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Open local import' }))
    fireEvent.click(screen.getByRole('button', { name: source('close') }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    fireEvent.click(screen.getByRole('button', { name: 'Open local import' }))
    const backdrop = requiredElement(
      document.querySelector('.dr-overlay[data-v-1cfb9bf1]')
    )
    fireEvent.pointerDown(backdrop, { button: 0, pointerType: 'mouse' })
    fireEvent.pointerUp(backdrop, { button: 0, pointerType: 'mouse' })
    fireEvent.click(backdrop)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(imported).toHaveBeenCalledTimes(0)
  })

  it('keeps seven nonempty locales', () => {
    for (const row of Object.values(SOURCE_CANVAS_IMPORT_MESSAGES)) {
      expect(row).toHaveLength(7)
      expect(
        row.every(
          (value) => typeof value === 'string' && value.trim().length > 0
        )
      ).toBe(true)
    }
  })
})
