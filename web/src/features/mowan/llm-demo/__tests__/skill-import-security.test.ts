import { crc32, deflateRawSync } from 'node:zlib'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { readSkillFile } from '../lib/skill-import'

interface EntryOptions {
  name?: string
  method?: number
  flags?: number
  descriptor?: boolean
  declaredSize?: number
}

function zip(
  text: string,
  options: EntryOptions = {}
): Uint8Array<ArrayBuffer> {
  const name = new TextEncoder().encode(options.name ?? 'SKILL.md')
  const plain = new TextEncoder().encode(text)
  const method = options.method ?? 0
  const data = method === 8 ? deflateRawSync(plain) : plain
  const flags = (options.flags ?? 0) | (options.descriptor ? 8 : 0)
  const size = options.declaredSize ?? plain.length
  const localSize =
    30 + name.length + data.length + (options.descriptor ? 16 : 0)
  const centralSize = 46 + name.length
  const bytes = new Uint8Array(localSize + centralSize + 22)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, 0x04034b50, true)
  view.setUint16(4, 20, true)
  view.setUint16(6, flags, true)
  view.setUint16(8, method, true)
  if (!options.descriptor) {
    view.setUint32(14, crc32(plain), true)
    view.setUint32(18, data.length, true)
    view.setUint32(22, size, true)
  }
  view.setUint16(26, name.length, true)
  bytes.set(name, 30)
  bytes.set(data, 30 + name.length)
  if (options.descriptor) {
    const offset = localSize - 16
    view.setUint32(offset, 0x08074b50, true)
    view.setUint32(offset + 4, crc32(plain), true)
    view.setUint32(offset + 8, data.length, true)
    view.setUint32(offset + 12, size, true)
  }
  view.setUint32(localSize, 0x02014b50, true)
  view.setUint16(localSize + 6, 20, true)
  view.setUint16(localSize + 8, flags, true)
  view.setUint16(localSize + 10, method, true)
  view.setUint32(localSize + 16, crc32(plain), true)
  view.setUint32(localSize + 20, data.length, true)
  view.setUint32(localSize + 24, size, true)
  view.setUint16(localSize + 28, name.length, true)
  bytes.set(name, localSize + 46)
  const end = localSize + centralSize
  view.setUint32(end, 0x06054b50, true)
  view.setUint16(end + 8, 1, true)
  view.setUint16(end + 10, 1, true)
  view.setUint32(end + 12, centralSize, true)
  view.setUint32(end + 16, localSize, true)
  return bytes
}

function file(bytes: Uint8Array<ArrayBuffer>): File {
  return new File([bytes], 'skill.zip', { type: 'application/zip' })
}

function central(bytes: Uint8Array<ArrayBuffer>): number {
  return new DataView(bytes.buffer).getUint32(bytes.length - 6, true)
}

function combineZips(
  archives: Uint8Array<ArrayBuffer>[]
): Uint8Array<ArrayBuffer> {
  const localSize = archives.reduce((size, bytes) => size + central(bytes), 0)
  const centralSize = archives.reduce(
    (size, bytes) => size + bytes.length - central(bytes) - 22,
    0
  )
  const result = new Uint8Array(localSize + centralSize + 22)
  const view = new DataView(result.buffer)
  let localCursor = 0
  let centralCursor = localSize
  for (const bytes of archives) {
    const start = central(bytes)
    result.set(bytes.subarray(0, start), localCursor)
    const directory = bytes.slice(start, -22)
    new DataView(directory.buffer).setUint32(42, localCursor, true)
    result.set(directory, centralCursor)
    localCursor += start
    centralCursor += directory.length
  }
  view.setUint32(centralCursor, 0x06054b50, true)
  view.setUint16(centralCursor + 8, archives.length, true)
  view.setUint16(centralCursor + 10, archives.length, true)
  view.setUint32(centralCursor + 12, centralSize, true)
  view.setUint32(centralCursor + 16, localSize, true)
  return result
}

afterEach(() => vi.unstubAllGlobals())

describe('bounded ZIP skill import', () => {
  it.each([0, 8])(
    'imports valid UTF-8 Markdown using method %s',
    async (method) => {
      const content = '---\nname: 测试技能\n---\n你好'
      await expect(
        readSkillFile(file(zip(content, { method })))
      ).resolves.toEqual({ name: '测试技能', content })
    }
  )

  it('imports a valid deflate data descriptor with zero local sizes', async () => {
    await expect(
      readSkillFile(file(zip('# skill', { method: 8, descriptor: true })))
    ).resolves.toMatchObject({ content: '# skill' })
  })

  it('retains fallback Markdown import when SKILL.md is absent', async () => {
    await expect(
      readSkillFile(file(zip('# fallback', { name: 'guide.md' })))
    ).resolves.toEqual({ name: 'guide', content: '# fallback' })
  })

  it.each([0, 8])(
    'accepts exactly 50000 decoded Chinese characters using method %s',
    async (method) => {
      await expect(
        readSkillFile(file(zip('中'.repeat(50_000), { method })))
      ).resolves.toMatchObject({ content: '中'.repeat(50_000) })
    }
  )

  it.each([0, 8])(
    'rejects 50001 decoded characters using method %s',
    async (method) => {
      await expect(
        readSkillFile(file(zip('中'.repeat(50_001), { method })))
      ).rejects.toThrow('50000')
    }
  )

  it('rejects a forged small declared size while actual deflate output exceeds 1 MB', async () => {
    await expect(
      readSkillFile(
        file(zip('x'.repeat(2 * 1024 * 1024), { method: 8, declaredSize: 1 }))
      )
    ).rejects.toThrow('1 MB')
  })

  it('rejects forged deflate size even when actual output is below 1 MB', async () => {
    await expect(
      readSkillFile(file(zip('# skill', { method: 8, declaredSize: 1 })))
    ).rejects.toThrow('size mismatch')
  })

  it('prefers nested SKILL.md over earlier fallback Markdown', async () => {
    const bytes = combineZips([
      zip('# fallback', { name: 'guide.md' }),
      zip('# preferred', { name: 'folder/SKILL.md', method: 8 }),
    ])
    await expect(readSkillFile(file(bytes))).resolves.toEqual({
      name: 'folder/SKILL',
      content: '# preferred',
    })
  })

  it('caps cumulative actual output across individually valid fallback files', async () => {
    const bytes = combineZips(
      Array.from({ length: 10 }, (_, index) =>
        zip(`${' '.repeat(900_000)}x`, { name: `guide-${index}.md`, method: 8 })
      )
    )
    await expect(readSkillFile(file(bytes))).rejects.toThrow('8 MB')
  })

  it('rejects malformed later headers even if the first entry is SKILL.md', async () => {
    const first = zip('# skill')
    const bytes = combineZips([first, zip('# guide', { name: 'guide.md' })])
    new DataView(bytes.buffer).setUint32(central(first), 0, true)
    await expect(readSkillFile(file(bytes))).rejects.toThrow('signature')
  })

  it('cancels output at the first overflowing chunk before reading the rest or joining buffers', async () => {
    let pulls = 0
    let cancelled = false
    class ChunkedDecompression {
      readable = new ReadableStream<Uint8Array>(
        {
          pull(controller) {
            pulls += 1
            controller.enqueue(new Uint8Array(400_000))
          },
          cancel() {
            cancelled = true
          },
        },
        { highWaterMark: 0 }
      )
      writable = new WritableStream<Uint8Array>()
    }
    vi.stubGlobal('DecompressionStream', ChunkedDecompression)
    await expect(readSkillFile(file(zip('x', { method: 8 })))).rejects.toThrow(
      '1 MB'
    )
    expect(pulls).toBe(3)
    expect(cancelled).toBe(true)
  })

  it('rejects central-only encryption flags', async () => {
    const bytes = zip('# skill')
    new DataView(bytes.buffer).setUint16(central(bytes) + 8, 1, true)
    await expect(readSkillFile(file(bytes))).rejects.toThrow('Encrypted')
  })

  it('rejects local encrypted flags', async () => {
    const bytes = zip('# skill')
    new DataView(bytes.buffer).setUint16(6, 1, true)
    await expect(readSkillFile(file(bytes))).rejects.toThrow('Encrypted')
  })

  it.each([0x40, 0x2000])(
    'rejects encryption metadata flag %s in both headers',
    async (flags) => {
      await expect(
        readSkillFile(file(zip('# skill', { flags })))
      ).rejects.toThrow('Encrypted')
    }
  )

  it('rejects an invalid local signature', async () => {
    const bytes = zip('# skill')
    new DataView(bytes.buffer).setUint32(0, 0, true)
    await expect(readSkillFile(file(bytes))).rejects.toThrow('signature')
  })

  it.each([
    ['method', 8, 8],
    ['flags', 6, 0x800],
    ['CRC', 14, 0],
    ['compressed size', 18, 0],
    ['uncompressed size', 22, 0],
  ] as const)(
    'rejects inconsistent local %s',
    async (_label, offset, value) => {
      const bytes = zip('# skill')
      const view = new DataView(bytes.buffer)
      if (offset < 14) view.setUint16(offset, value, true)
      else view.setUint32(offset, value, true)
      await expect(readSkillFile(file(bytes))).rejects.toThrow('mismatch')
    }
  )

  it('rejects a local filename differing from the central filename', async () => {
    const bytes = zip('# skill')
    bytes[30] = 88
    await expect(readSkillFile(file(bytes))).rejects.toThrow('mismatch')
  })

  it('rejects actual stored length differing from both declared sizes', async () => {
    await expect(
      readSkillFile(file(zip('# skill', { declaredSize: 1 })))
    ).rejects.toThrow('size mismatch')
  })

  it('rejects corrupt stored content with the original CRC', async () => {
    const bytes = zip('# skill')
    bytes[38] ^= 1
    await expect(readSkillFile(file(bytes))).rejects.toThrow('CRC mismatch')
  })

  it('rejects a corrupt data descriptor', async () => {
    const bytes = zip('# skill', { method: 8, descriptor: true })
    new DataView(bytes.buffer).setUint32(central(bytes) - 12, 0, true)
    await expect(readSkillFile(file(bytes))).rejects.toThrow('descriptor')
  })

  it('imports a valid data descriptor without its optional signature', async () => {
    const original = zip('# skill', { method: 8, descriptor: true })
    const start = central(original)
    const bytes = new Uint8Array(original.length - 4)
    bytes.set(original.subarray(0, start - 16))
    bytes.set(original.subarray(start - 12), start - 16)
    new DataView(bytes.buffer).setUint32(bytes.length - 6, start - 4, true)
    await expect(readSkillFile(file(bytes))).resolves.toMatchObject({
      content: '# skill',
    })
  })

  it('rejects truncated central metadata instead of accepting an earlier SKILL.md', async () => {
    const bytes = zip('# skill')
    const view = new DataView(bytes.buffer)
    view.setUint16(bytes.length - 14, 2, true)
    view.setUint16(bytes.length - 12, 2, true)
    await expect(readSkillFile(file(bytes))).rejects.toThrow('central')
  })

  it('rejects invalid central name bounds explicitly', async () => {
    const bytes = zip('# skill')
    new DataView(bytes.buffer).setUint16(central(bytes) + 28, 0xffff, true)
    await expect(readSkillFile(file(bytes))).rejects.toThrow('central')
  })

  it('rejects multi-disk ZIP', async () => {
    const bytes = zip('# skill')
    new DataView(bytes.buffer).setUint16(bytes.length - 18, 1, true)
    await expect(readSkillFile(file(bytes))).rejects.toThrow('Multi-disk')
  })

  it('rejects an unsupported compression method', async () => {
    await expect(
      readSkillFile(file(zip('# skill', { method: 99 })))
    ).rejects.toThrow('Unsupported')
  })

  it('propagates decompression failure as failure', async () => {
    const bytes = zip('# skill', { method: 8 })
    bytes[38] = 0xff
    await expect(readSkillFile(file(bytes))).rejects.toThrow()
  })

  it('reports browsers without DecompressionStream', async () => {
    vi.stubGlobal('DecompressionStream', undefined)
    await expect(
      readSkillFile(file(zip('# skill', { method: 8 })))
    ).rejects.toThrow('cannot decompress')
  })
})
