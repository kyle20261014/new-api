export interface ImportedSkillText {
  name: string
  content: string
}

const MAX_CONTENT = 50_000
const MAX_ZIP_BYTES = 8 * 1024 * 1024
const MAX_ENTRY_BYTES = 1024 * 1024
const MAX_ENTRIES = 200
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb8_8320 ^ (value >>> 1) : value >>> 1
    }
    table[index] = value >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array): number {
  let crc = 0xffff_ffff
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffff_ffff) >>> 0
}

function parseFrontmatterName(text: string): string | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  if (!match) return null
  const nameLine = /^name:\s*(.+)$/m.exec(match[1])
  return nameLine ? nameLine[1].trim().replaceAll(/^["']|["']$/g, '') : null
}

async function inflateRaw(
  bytes: Uint8Array,
  limit: number
): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser cannot decompress ZIP files in the demo.')
  }
  const source = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes)
      controller.close()
    },
  })
  const decompression = new DecompressionStream(
    'deflate-raw'
  ) as unknown as TransformStream<Uint8Array, Uint8Array>
  const reader = source.pipeThrough(decompression).getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > limit) {
        await reader.cancel()
        throw new Error(
          'Skill entry is larger than 1 MB or ZIP expanded data exceeds 8 MB.'
        )
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  const output = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    output.set(chunk, offset)
    offset += chunk.byteLength
  }
  return output
}

interface ZipEntry {
  name: string
  method: number
  expectedCrc: number
  compressedSize: number
  uncompressedSize: number
  dataStart: number
}

function readZipEntries(buffer: ArrayBuffer): ZipEntry[] {
  const view = new DataView(buffer)
  if (view.byteLength < 22) throw new Error('ZIP file is too small.')
  if (view.byteLength > MAX_ZIP_BYTES) {
    throw new Error('ZIP file is larger than 8 MB.')
  }
  let eocd = -1
  const scanStart = Math.max(0, view.byteLength - 65_557)
  for (let offset = view.byteLength - 22; offset >= scanStart; offset -= 1) {
    if (
      view.getUint32(offset, true) === 0x0605_4b50 &&
      offset + 22 + view.getUint16(offset + 20, true) === view.byteLength
    ) {
      eocd = offset
      break
    }
  }
  if (eocd < 0) throw new Error('Invalid ZIP: end record not found.')
  const entryCount = view.getUint16(eocd + 10, true)
  if (
    view.getUint16(eocd + 4, true) !== 0 ||
    view.getUint16(eocd + 6, true) !== 0 ||
    view.getUint16(eocd + 8, true) !== entryCount
  ) {
    throw new Error('Multi-disk ZIP files are not supported.')
  }
  if (entryCount > MAX_ENTRIES) {
    throw new Error('ZIP contains too many entries.')
  }
  const centralStart = view.getUint32(eocd + 16, true)
  const centralEnd = centralStart + view.getUint32(eocd + 12, true)
  if (centralEnd !== eocd) {
    throw new Error('Invalid ZIP: central directory out of range.')
  }
  let cursor = centralStart
  const entries: ZipEntry[] = []
  for (let index = 0; index < entryCount; index += 1) {
    if (
      cursor + 46 > centralEnd ||
      view.getUint32(cursor, true) !== 0x0201_4b50
    ) {
      throw new Error('Invalid ZIP: truncated central directory.')
    }
    const flags = view.getUint16(cursor + 8, true)
    const expectedCrc = view.getUint32(cursor + 16, true)
    const method = view.getUint16(cursor + 10, true)
    const compressedSize = view.getUint32(cursor + 20, true)
    const uncompressedSize = view.getUint32(cursor + 24, true)
    const nameLength = view.getUint16(cursor + 28, true)
    const extraLength = view.getUint16(cursor + 30, true)
    const commentLength = view.getUint16(cursor + 32, true)
    const localOffset = view.getUint32(cursor + 42, true)
    const nextCursor = cursor + 46 + nameLength + extraLength + commentLength
    if (nextCursor > centralEnd) {
      throw new Error('Invalid ZIP: central entry out of range.')
    }
    if (view.getUint16(cursor + 34, true) !== 0) {
      throw new Error('Multi-disk ZIP files are not supported.')
    }
    if (
      compressedSize === 0xffff_ffff ||
      uncompressedSize === 0xffff_ffff ||
      localOffset === 0xffff_ffff
    ) {
      throw new Error('ZIP64 entries are not supported.')
    }
    if (localOffset + 30 > centralStart) {
      throw new Error('Invalid ZIP: local header out of range.')
    }
    if (view.getUint32(localOffset, true) !== 0x0403_4b50) {
      throw new Error('Invalid ZIP: local header signature mismatch.')
    }
    const localFlags = view.getUint16(localOffset + 6, true)
    if (((flags | localFlags) & 0x2041) !== 0) {
      throw new Error('Encrypted ZIP entries are not supported.')
    }
    if (
      flags !== localFlags ||
      method !== view.getUint16(localOffset + 8, true)
    ) {
      throw new Error('Invalid ZIP: local header flags or method mismatch.')
    }
    const localNameLength = view.getUint16(localOffset + 26, true)
    const localExtraLength = view.getUint16(localOffset + 28, true)
    const dataStart = localOffset + 30 + localNameLength + localExtraLength
    const dataEnd = dataStart + compressedSize
    if (dataEnd > centralStart) throw new Error('Invalid ZIP: truncated entry.')
    const nameBytes = new Uint8Array(buffer, cursor + 46, nameLength)
    const localNameBytes = new Uint8Array(
      buffer,
      localOffset + 30,
      localNameLength
    )
    if (
      nameLength !== localNameLength ||
      !nameBytes.every((byte, position) => byte === localNameBytes[position])
    ) {
      throw new Error('Invalid ZIP: local filename mismatch.')
    }
    const localCrc = view.getUint32(localOffset + 14, true)
    const localCompressedSize = view.getUint32(localOffset + 18, true)
    const localUncompressedSize = view.getUint32(localOffset + 22, true)
    const hasDescriptor = (flags & 8) !== 0
    if (hasDescriptor) {
      if (
        (localCrc !== 0 && localCrc !== expectedCrc) ||
        (localCompressedSize !== 0 && localCompressedSize !== compressedSize) ||
        (localUncompressedSize !== 0 &&
          localUncompressedSize !== uncompressedSize)
      ) {
        throw new Error('Invalid ZIP: local header size or CRC mismatch.')
      }
      let descriptor = dataEnd
      if (descriptor + 12 > centralStart) {
        throw new Error('Invalid ZIP: truncated data descriptor.')
      }
      if (view.getUint32(descriptor, true) === 0x0807_4b50) descriptor += 4
      if (
        descriptor + 12 > centralStart ||
        view.getUint32(descriptor, true) !== expectedCrc ||
        view.getUint32(descriptor + 4, true) !== compressedSize ||
        view.getUint32(descriptor + 8, true) !== uncompressedSize
      ) {
        throw new Error('Invalid ZIP: data descriptor mismatch.')
      }
    } else if (
      localCrc !== expectedCrc ||
      localCompressedSize !== compressedSize ||
      localUncompressedSize !== uncompressedSize
    ) {
      throw new Error('Invalid ZIP: local header size or CRC mismatch.')
    }
    entries.push({
      name: new TextDecoder().decode(nameBytes),
      method,
      expectedCrc,
      compressedSize,
      uncompressedSize,
      dataStart,
    })
    cursor = nextCursor
  }
  if (cursor !== centralEnd) {
    throw new Error('Invalid ZIP: central directory size mismatch.')
  }
  return entries
}

export async function readSkillZip(file: File): Promise<ImportedSkillText> {
  if (file.size > MAX_ZIP_BYTES) {
    throw new Error('ZIP file is larger than 8 MB.')
  }
  const buffer = await file.arrayBuffer()
  const entries = readZipEntries(buffer)
  let fallback: ImportedSkillText | null = null
  let expandedBytes = 0
  for (const entry of entries) {
    const name = entry.name
    if (name.endsWith('.md') && !name.startsWith('__MACOSX')) {
      if (entry.uncompressedSize > MAX_ENTRY_BYTES) {
        throw new Error('Skill entry is larger than 1 MB.')
      }
      const compressed = new Uint8Array(
        buffer,
        entry.dataStart,
        entry.compressedSize
      )
      const limit = Math.min(MAX_ENTRY_BYTES, MAX_ZIP_BYTES - expandedBytes)
      let plain: Uint8Array
      if (entry.method === 0) {
        plain = compressed
      } else if (entry.method === 8) {
        plain = await inflateRaw(compressed, limit)
      } else {
        throw new Error(`Unsupported ZIP compression method: ${entry.method}.`)
      }
      if (plain.byteLength > limit) {
        throw new Error(
          'Skill entry is larger than 1 MB or ZIP expanded data exceeds 8 MB.'
        )
      }
      expandedBytes += plain.byteLength
      if (plain.byteLength !== entry.uncompressedSize) {
        throw new Error('Invalid ZIP: uncompressed size mismatch.')
      }
      if (crc32(plain) !== entry.expectedCrc) {
        throw new Error('Invalid ZIP: CRC mismatch.')
      }
      const content = new TextDecoder().decode(plain).trim()
      if (!content) throw new Error('SKILL.md is empty.')
      if (content.length > MAX_CONTENT) {
        throw new Error(`Skill content exceeds ${MAX_CONTENT} characters.`)
      }
      const parsed = {
        name: parseFrontmatterName(content) ?? name.replace(/\.md$/, ''),
        content,
      }
      if (
        /^skill\.md$/i.test(name) ||
        name.toLowerCase().endsWith('/skill.md')
      ) {
        return parsed
      }
      if (!fallback) fallback = parsed
    }
  }
  if (fallback) return fallback
  throw new Error('ZIP must contain SKILL.md or a Markdown skill file.')
}

export async function readSkillFile(file: File): Promise<ImportedSkillText> {
  if (file.size > MAX_ZIP_BYTES) {
    throw new Error('Skill file is larger than 8 MB.')
  }
  if (file.name.toLowerCase().endsWith('.zip') || file.type.includes('zip')) {
    return readSkillZip(file)
  }
  const text = (await file.text()).trim()
  if (!text) throw new Error('Skill file is empty.')
  if (text.length > MAX_CONTENT) {
    throw new Error(`Skill content exceeds ${MAX_CONTENT} characters.`)
  }
  return {
    name: parseFrontmatterName(text) ?? file.name.replace(/\.(md|txt)$/i, ''),
    content: text,
  }
}
