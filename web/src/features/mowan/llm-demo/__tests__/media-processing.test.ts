import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { OPERATIONS } from '../components/MediaProcessing'
import { translate } from '../i18n/messages'

const APPROVED = [
  'query',
  'trim',
  'convert',
  'gif',
  'extract',
  'mute',
  'dub',
  'bgm',
  'compress',
  'speed',
  'volume',
  'join',
  'screenshot',
  'resize',
  'crop',
  'rotate',
  'flip',
  'reverse',
]

interface FixtureManifestEntry {
  id: string
  url: string
  mime: string
  bytes: number
  sha256: string
  role: 'input' | 'result'
  operation?: string
  samplePolicy?: string
  media?: {
    streams: Array<{
      codec_name: string
      codec_type: 'video' | 'audio'
      width?: number
      height?: number
    }>
    format?: { duration?: string }
  }
}

const fixtureRoot = path.resolve(process.cwd(), 'demo-public/llm-demo/fixtures')
const fixtureManifest = JSON.parse(
  readFileSync(path.join(fixtureRoot, 'fixture-manifest.json'), 'utf8')
) as FixtureManifestEntry[]

describe('A20 media processing contract', () => {
  it('exposes exactly the approved 18 operations', () => {
    expect(OPERATIONS.map((operation) => operation.id)).toEqual(APPROVED)
  })

  it('gives every operation an output contract and a user-visible note', () => {
    for (const operation of OPERATIONS) {
      expect(operation.output).toBeTruthy()
      expect(translate(operation.noteKey, 'zhCN').length).toBeGreaterThan(8)
    }
    expect(
      new Set(OPERATIONS.map((operation) => operation.output)).size
    ).toBeGreaterThanOrEqual(4)
    expect(
      new Set(OPERATIONS.map((operation) => operation.fixture).filter(Boolean))
        .size
    ).toBeGreaterThanOrEqual(7)
  })

  it('maps dubbed, BGM, and join outputs to their own real local samples', () => {
    const expected = {
      dub: 'operation-dub.mp4',
      bgm: 'operation-bgm.mp4',
      join: 'operation-join.mp4',
    } as const

    expect(
      Object.fromEntries(
        OPERATIONS.filter((operation) => operation.id in expected).map(
          (operation) => [operation.id, operation.fixture]
        )
      )
    ).toEqual(expected)

    const durations: Record<string, string> = {}
    for (const [operation, fixture] of Object.entries(expected)) {
      const entry = fixtureManifest.find(
        (candidate) =>
          candidate.id === fixture.replace(/\.mp4$/, '') &&
          candidate.operation === operation
      )
      expect(entry, `${operation} manifest entry`).toBeDefined()
      if (!entry) {
        return
      }

      const bytes = readFileSync(path.join(fixtureRoot, fixture))
      expect(entry.url).toBe(`/llm-demo/fixtures/${fixture}`)
      expect(entry.mime).toBe('video/mp4')
      expect(entry.bytes).toBe(bytes.byteLength)
      expect(entry.sha256).toBe(
        createHash('sha256').update(bytes).digest('hex')
      )
      expect(entry.role).toBe('result')
      expect(entry.samplePolicy).toBe(
        'Fixed representative sample; not a conversion of arbitrary user uploads.'
      )
      expect(
        entry.media?.streams.some(
          (stream) =>
            stream.codec_type === 'video' &&
            stream.codec_name === 'h264' &&
            stream.width === 960 &&
            stream.height === 540
        )
      ).toBe(true)
      expect(
        entry.media?.streams.some(
          (stream) =>
            stream.codec_type === 'audio' && stream.codec_name === 'aac'
        )
      ).toBe(true)
      durations[operation] = entry.media?.format?.duration ?? ''
    }

    expect(durations).toEqual({
      dub: '6.000000',
      bgm: '6.000000',
      join: '12.000000',
    })
  })
})
