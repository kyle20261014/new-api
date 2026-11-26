import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Dialog } from '../dialog'

afterEach(cleanup)

describe('demo dialog close affordance', () => {
  it('keeps the localized close control above dialog headers and reports close', () => {
    const onOpenChange = vi.fn()
    render(
      <Dialog open onOpenChange={onOpenChange} title='Advanced settings'>
        <div>Body</div>
      </Dialog>
    )

    const close =
      document.querySelector<HTMLButtonElement>('.demo-dialog-close')
    expect(close).not.toBeNull()
    if (!close) throw new Error('Expected a dialog close button')
    expect(close.getAttribute('aria-label')).toBeTruthy()
    expect(close.className).toContain('z-30')
    fireEvent.click(close)
    expect(onOpenChange.mock.calls[0]?.[0]).toBe(false)
  })
})
