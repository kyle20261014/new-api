import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useDemoStore } from '../../store'
import { DemoControl } from '../DemoControl'

const panels = [
  ['资产库', 'assets'],
  ['产物清单', 'artifacts'],
  ['来源覆盖', 'coverage'],
] as const

describe('demo control panel handoff', () => {
  beforeEach(() => {
    localStorage.clear()
    useDemoStore.getState().resetDemo()
  })

  afterEach(() => {
    localStorage.clear()
  })

  it('closes the control menu before opening each handoff panel', async () => {
    const onOpenPanel = vi.fn()
    render(<DemoControl onOpenPanel={onOpenPanel} />)

    for (const [label, panel] of panels) {
      fireEvent.click(screen.getByRole('button', { name: '演示控制' }))
      expect(
        screen.getByRole('dialog', { name: '演示控制' })
      ).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: label }))
      expect(onOpenPanel).toHaveBeenLastCalledWith(panel)
      await waitFor(() =>
        expect(
          screen.queryByRole('dialog', { name: '演示控制' })
        ).not.toBeInTheDocument()
      )
    }
  })

  it('uses the active language for reset scope, ledger and cancel', () => {
    useDemoStore.setState({ language: 'fr' })
    render(<DemoControl />)

    fireEvent.click(screen.getByRole('button', { name: 'Contrôles démo' }))
    expect(screen.getByText(/Débité/)).toBeInTheDocument()
    expect(screen.getByText(/Remboursé/)).toBeInTheDocument()
    expect(screen.getByText(/Tâches/)).toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('button', { name: 'Réinitialiser la démo' })
    )
    expect(screen.getByText(/ressources et blobs locaux/)).toBeInTheDocument()

    const cancel = screen.getByRole('button', { name: 'Annuler' })
    fireEvent.click(cancel)
    expect(
      screen.queryByText(/ressources et blobs locaux/)
    ).not.toBeInTheDocument()
  })
})
