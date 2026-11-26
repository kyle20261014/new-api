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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import i18n, { resources } from '@/i18n/config'

import * as assetsApi from '../assets/api'
import { AssetsDialog } from '../assets/AssetsDialog'
import { ReferenceAssetPickerDialog } from '../assets/ReferenceAssetPickerDialog'
import { TextAssetPickerDialog } from '../assets/TextAssetPickerDialog'
import type { WorkspaceAssetItem } from '../assets/types'

const SAMPLE_ASSETS: WorkspaceAssetItem[] = [
  {
    id: 'ast_char_1',
    user_id: 10,
    kind: 'image',
    semantic_tag: 'character',
    name: 'Hero Character Sheet',
    description: 'Main protagonist portrait',
    mime_type: 'image/png',
    file_ext: '.png',
    size_bytes: 204800,
    url: '/api/mowan/workspace/assets/ast_char_1/content',
    meta: {},
    pinned: false,
    locked: false,
    permanent: false,
    expires_at: '2026-12-26T00:00:00Z',
    created_at: 1700000100,
    updated_at: 1700000100,
  },
  {
    id: 'ast_scene_2',
    user_id: 10,
    kind: 'image',
    semantic_tag: 'scene',
    name: 'Cyberpunk Alley',
    description: 'Night rain street scene',
    mime_type: 'image/png',
    file_ext: '.png',
    size_bytes: 409600,
    url: '/api/mowan/workspace/assets/ast_scene_2/content',
    meta: {},
    pinned: false,
    locked: false,
    permanent: false,
    expires_at: '2026-12-26T00:00:00Z',
    created_at: 1700000200,
    updated_at: 1700000200,
  },
  {
    id: 'ast_text_3',
    user_id: 10,
    kind: 'text',
    semantic_tag: '',
    name: 'Code Review Checklist',
    description: 'Permanent prompt template',
    text_content: 'Check security, billing bounds, and edge cases.',
    mime_type: 'text/plain',
    file_ext: '.txt',
    size_bytes: 48,
    url: '',
    meta: {},
    pinned: true,
    locked: false,
    permanent: true,
    expires_at: null,
    created_at: 1700000300,
    updated_at: 1700000300,
  },
]

function createQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
}

beforeEach(async () => {
  i18n.addResourceBundle(
    'en',
    'translation',
    resources.en.translation,
    true,
    true
  )
  await i18n.changeLanguage('en')
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Workspace Asset Library Dialogs (A5)', () => {
  it('renders retention badges (Permanent vs 30d) and filters images by semantic tag', async () => {
    const listSpy = vi
      .spyOn(assetsApi, 'listWorkspaceAssets')
      .mockImplementation(async (params) => {
        const filtered = SAMPLE_ASSETS.filter((item) => {
          if (
            params?.kind &&
            params.kind !== 'all' &&
            item.kind !== params.kind
          ) {
            return false
          }
          if (
            params?.semantic_tag &&
            params.semantic_tag !== 'all' &&
            item.semantic_tag !== params.semantic_tag
          ) {
            return false
          }
          return true
        })
        return { items: filtered, total: filtered.length }
      })

    render(
      <QueryClientProvider client={createQueryClient()}>
        <AssetsDialog open onOpenChange={vi.fn()} />
      </QueryClientProvider>
    )

    expect(await screen.findByText('Hero Character Sheet')).toBeInTheDocument()
    expect(screen.getByText('Code Review Checklist')).toBeInTheDocument()
    expect(screen.getByText('Permanent')).toBeInTheDocument()
    expect(screen.getAllByText('30d').length).toBeGreaterThanOrEqual(2)

    // Filter by Character semantic tag
    const semanticGroup = screen.getByRole('group', {
      name: 'Filter images by semantic tag',
    })
    fireEvent.click(
      within(semanticGroup).getByRole('button', { name: 'Character' })
    )
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(
        expect.objectContaining({ semantic_tag: 'character' }),
        expect.anything()
      )
    })
    expect(await screen.findByText('Hero Character Sheet')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByText('Cyberpunk Alley')).not.toBeInTheDocument()
    })
  })

  it('inserts a permanent text asset via TextAssetPickerDialog', async () => {
    vi.spyOn(assetsApi, 'listWorkspaceAssets').mockResolvedValue({
      items: [SAMPLE_ASSETS[2]],
      total: 1,
    })
    const onInsertText = vi.fn()
    const onOpenChange = vi.fn()

    render(
      <QueryClientProvider client={createQueryClient()}>
        <TextAssetPickerDialog
          open
          onOpenChange={onOpenChange}
          onInsertText={onInsertText}
        />
      </QueryClientProvider>
    )

    expect(await screen.findByText('Code Review Checklist')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Insert' }))

    expect(onInsertText).toHaveBeenCalledWith(
      'Check security, billing bounds, and edge cases.',
      SAMPLE_ASSETS[2]
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('enforces maxSelect limit and allowedKinds in ReferenceAssetPickerDialog', async () => {
    vi.spyOn(assetsApi, 'listWorkspaceAssets').mockResolvedValue({
      items: SAMPLE_ASSETS,
      total: SAMPLE_ASSETS.length,
    })
    const onConfirm = vi.fn()
    const onOpenChange = vi.fn()

    render(
      <QueryClientProvider client={createQueryClient()}>
        <ReferenceAssetPickerDialog
          open
          onOpenChange={onOpenChange}
          allowedKinds={['image']}
          maxSelect={1}
          onConfirm={onConfirm}
        />
      </QueryClientProvider>
    )

    // Text asset must be excluded when allowedKinds=['image']
    expect(await screen.findByText('Hero Character Sheet')).toBeInTheDocument()
    expect(screen.getByText('Cyberpunk Alley')).toBeInTheDocument()
    expect(screen.queryByText('Code Review Checklist')).not.toBeInTheDocument()

    const checkboxes = screen.getAllByRole('checkbox')
    expect(checkboxes).toHaveLength(2)

    fireEvent.click(checkboxes[0])
    expect(checkboxes[0]).toHaveAttribute('aria-checked', 'true')

    // Second click blocked by maxSelect=1
    fireEvent.click(checkboxes[1])
    expect(checkboxes[1]).toHaveAttribute('aria-checked', 'false')

    fireEvent.click(screen.getByRole('button', { name: 'Confirm (1)' }))
    expect(onConfirm).toHaveBeenCalledWith([SAMPLE_ASSETS[0]])
  })

  it('retains selected items across filter changes and localizes semantic tag badges (A5-MINOR-2)', async () => {
    vi.spyOn(assetsApi, 'listWorkspaceAssets').mockImplementation(
      async (params) => {
        const filtered = SAMPLE_ASSETS.filter((item) => {
          if (
            params?.semantic_tag &&
            params.semantic_tag !== 'all' &&
            item.semantic_tag !== params.semantic_tag
          ) {
            return false
          }
          return true
        })
        return { items: filtered, total: filtered.length }
      }
    )
    const onConfirm = vi.fn()
    const onOpenChange = vi.fn()

    render(
      <QueryClientProvider client={createQueryClient()}>
        <ReferenceAssetPickerDialog
          open
          onOpenChange={onOpenChange}
          allowedKinds={['image']}
          maxSelect={3}
          onConfirm={onConfirm}
        />
      </QueryClientProvider>
    )

    expect(await screen.findByText('Hero Character Sheet')).toBeInTheDocument()
    // Badge MUST be localized ('Character') rather than raw enum ('character')
    expect(screen.queryByText(/^character$/)).not.toBeInTheDocument()

    // Select Hero Character Sheet, then switch filter to Scene so Hero disappears from filteredItems
    const checkboxes = screen.getAllByRole('checkbox')
    fireEvent.click(checkboxes[0])
    expect(checkboxes[0]).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Scene' }))
    await waitFor(() => {
      expect(screen.queryByText('Hero Character Sheet')).not.toBeInTheDocument()
    })
    expect(await screen.findByText('Cyberpunk Alley')).toBeInTheDocument()

    // Confirm MUST still return the previously selected Character asset!
    fireEvent.click(screen.getByRole('button', { name: 'Confirm (1)' }))
    expect(onConfirm).toHaveBeenCalledWith([SAMPLE_ASSETS[0]])
  })
})
