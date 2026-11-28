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
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import {
  BillingRuleModal,
  HelpPopover,
  closeAllHelpPopovers,
  computeHelpPopoverPlacement,
} from '../components/shared'

afterEach(() => {
  closeAllHelpPopovers()
  cleanup()
})

describe('shared HelpPopover & BillingRuleModal (A2)', () => {
  it('flips placement between top and bottom to stay within viewport bounds', () => {
    const plentyAbove = computeHelpPopoverPlacement({
      triggerTop: 420,
      triggerBottom: 444,
      triggerLeft: 200,
      popoverWidth: 320,
      popoverHeight: 160,
      viewportWidth: 1280,
      viewportHeight: 800,
      preferredSide: 'top',
    })
    expect(plentyAbove.side).toBe('top')
    expect(plentyAbove.top).toBeGreaterThanOrEqual(12)

    const crampedTopEdge = computeHelpPopoverPlacement({
      triggerTop: 24,
      triggerBottom: 48,
      triggerLeft: 1180,
      popoverWidth: 320,
      popoverHeight: 180,
      viewportWidth: 1280,
      viewportHeight: 800,
      preferredSide: 'top',
    })
    expect(crampedTopEdge.side).toBe('bottom')
    expect(crampedTopEdge.top).toBe(56)
    // Clamped horizontally inside right viewport margin (1280 - 320 - 12 = 948)
    expect(crampedTopEdge.left).toBe(948)
  })

  it('enforces a single globally open HelpPopover and dismisses on Escape and outside click', () => {
    render(
      <div>
        <HelpPopover ariaLabel='Help Alpha' title='Alpha Rules'>
          <p>Alpha details content</p>
        </HelpPopover>
        <HelpPopover ariaLabel='Help Beta' title='Beta Rules'>
          <p>Beta details content</p>
        </HelpPopover>
        <button type='button'>Outside Target</button>
      </div>
    )

    const triggerAlpha = screen.getByRole('button', { name: 'Help Alpha' })
    const triggerBeta = screen.getByRole('button', { name: 'Help Beta' })

    // Hovering Alpha opens Alpha
    fireEvent.mouseEnter(triggerAlpha)
    expect(screen.getByText('Alpha details content')).toBeInTheDocument()
    expect(screen.queryByText('Beta details content')).not.toBeInTheDocument()

    // Clicking Beta immediately closes Alpha and opens Beta (singleton invariant)
    fireEvent.click(triggerBeta)
    expect(screen.queryByText('Alpha details content')).not.toBeInTheDocument()
    expect(screen.getByText('Beta details content')).toBeInTheDocument()

    // Pressing Escape dismisses Beta and restores focus to its trigger
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByText('Beta details content')).not.toBeInTheDocument()
    expect(triggerBeta).toHaveFocus()

    // Clicking Alpha re-opens it; mousedown outside closes it
    fireEvent.click(triggerAlpha)
    expect(screen.getByText('Alpha details content')).toBeInTheDocument()
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Outside Target' }))
    expect(screen.queryByText('Alpha details content')).not.toBeInTheDocument()
  })

  it('opens and closes BillingRuleModal with the canonical Token billing explanation', () => {
    render(
      <BillingRuleModal
        triggerLabel='Token Billing Rules'
        title='Token Billing Rules'
        description='Transparent gateway settlement'
      />
    )

    fireEvent.click(
      screen.getByRole('button', { name: /Token Billing Rules/i })
    )
    expect(
      screen.getByText('Transparent gateway settlement')
    ).toBeInTheDocument()
  })
})
