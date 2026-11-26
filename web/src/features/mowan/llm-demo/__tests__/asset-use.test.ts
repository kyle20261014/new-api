import { afterEach, describe, expect, it, vi } from 'vitest'

import * as assetStore from '../lib/asset-store'
import { attachmentFromAsset, makeAttachment } from '../lib/asset-use'
import { useDemoStore } from '../store'
import type { AssetRecord } from '../types'

const initial = useDemoStore.getState()
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  useDemoStore.setState(initial, true)
})

describe('asset reuse', () => {
  it.each(['save', 'cleanup', 'normal'] as const)(
    'preserves cancellation semantics when %s storage fails',
    async (mode) => {
      const failure =
        mode === 'cleanup'
          ? new Error('cleanup storage failed')
          : new DOMException('Storage quota exceeded.', 'QuotaExceededError')
      let finish: (() => void) | undefined
      vi.spyOn(assetStore, 'saveAssetBlob').mockImplementation(async () => {
        await new Promise<void>((resolve) => {
          finish = resolve
        })
        if (mode !== 'cleanup') throw failure
      })
      vi.spyOn(assetStore, 'deleteAssetBlob').mockRejectedValue(failure)
      const pending = makeAttachment(
        new File(['image'], 'reference.png', { type: 'image/png' })
      )
      const outcome = pending.then(
        (value) => value,
        (error: unknown) => error
      )
      if (mode !== 'normal') useDemoStore.getState().resetDemo()
      const assets = useDemoStore.getState().assets
      finish?.()
      const result = await outcome
      if (mode === 'normal') expect(result).toBe(failure)
      else expect(result).toMatchObject({ name: 'AbortError' })
      expect(useDemoStore.getState().assets).toEqual(assets)
    }
  )

  it('keeps the original asset link while exposing an attachment', () => {
    const asset: AssetRecord = {
      id: 'asset-1',
      name: '参考图.png',
      mime: 'image/png',
      size: 2048,
      kind: 'image',
      createdAt: 1,
      url: 'blob:local',
      source: 'upload',
    }
    expect(attachmentFromAsset(asset)).toEqual({
      id: 'reuse-asset-1',
      name: '参考图.png',
      mime: 'image/png',
      size: 2048,
      kind: 'image',
      url: 'blob:local',
      assetId: 'asset-1',
    })
  })

  it.each(['reset', 'switch', 'normal'] as const)(
    'handles %s while the shared upload is saving',
    async (mode) => {
      let resolveSave: (() => void) | undefined
      const blobs = new Map<string, Blob>()
      vi.spyOn(assetStore, 'saveAssetBlob').mockImplementation(
        async (id, blob) => {
          await new Promise<void>((resolve) => {
            resolveSave = resolve
          })
          blobs.set(id, blob)
        }
      )
      vi.spyOn(assetStore, 'deleteAssetBlob').mockImplementation(async (id) => {
        blobs.delete(id)
      })
      const create = vi.fn(() => 'blob:shared-upload')
      const Original = URL
      vi.stubGlobal(
        'URL',
        class extends Original {
          static createObjectURL = create
        }
      )
      const pending = makeAttachment(
        new File(['image'], 'reference.png', { type: 'image/png' })
      )
      const outcome = pending.then(
        (attachment) => attachment,
        (error: unknown) => error
      )
      if (mode === 'reset') useDemoStore.getState().resetDemo()
      if (mode === 'switch') {
        useDemoStore.setState({
          activeAgentId: 'haibaos2',
          activeAgentRunId: null,
        })
      }
      const baseline = useDemoStore.getState().assets
      resolveSave?.()
      const result = await outcome
      if (mode === 'reset') {
        expect(result).toMatchObject({ name: 'AbortError' })
        expect(useDemoStore.getState().assets).toEqual(baseline)
        expect([...blobs.keys()]).toEqual([])
        expect(create).not.toHaveBeenCalled()
      } else {
        expect(result).toMatchObject({
          name: 'reference.png',
          url: 'blob:shared-upload',
        })
        expect(useDemoStore.getState().assets).toHaveLength(baseline.length + 1)
        expect([...blobs.keys()]).toHaveLength(1)
      }
    }
  )
})
