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
import { strFromU8, unzipSync } from 'fflate'

const MAX_ZIP_UPLOAD_BYTES = 5 * 1024 * 1024
const MAX_ZIP_UNCOMPRESSED_BYTES = 2 * 1024 * 1024

function isSafeZipEntryPath(entryPath: string): boolean {
  const normalized = entryPath.replaceAll('\\', '/')
  if (
    normalized.startsWith('/') ||
    normalized.includes('../') ||
    normalized.includes('/..') ||
    normalized === '..'
  ) {
    return false
  }
  return true
}

/**
 * Extracts the primary `.md` or `.txt` skill payload from a `.zip` bundle using `fflate`
 * with strict zip-slip path traversal and uncompressed byte ceiling checks (A19).
 */
export async function extractSkillTextFromFile(
  file: File
): Promise<{ filename: string; rawText: string }> {
  const lower = file.name.toLowerCase()
  if (lower.endsWith('.zip')) {
    if (file.size > MAX_ZIP_UPLOAD_BYTES) {
      throw new Error('ZIP file exceeds 5 MB limit')
    }
    const buf = new Uint8Array(await file.arrayBuffer())
    // Zip-bomb & zip-slip defense-in-depth BEFORE decompression via fflate filter!
    let declaredUncompressedBytes = 0
    let filterErr: Error | null = null
    const entries = unzipSync(buf, {
      filter(entry) {
        if (!isSafeZipEntryPath(entry.name)) {
          filterErr = new Error(`Unsafe zip entry path blocked: ${entry.name}`)
          return false
        }
        if (entry.name.endsWith('/')) return false
        const origSize = entry.originalSize ?? 0
        if (origSize > MAX_ZIP_UNCOMPRESSED_BYTES) {
          filterErr = new Error('ZIP extracted content exceeds 2 MB limit')
          return false
        }
        declaredUncompressedBytes += origSize
        if (declaredUncompressedBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
          filterErr = new Error('ZIP extracted content exceeds 2 MB limit')
          return false
        }
        const lowerEntry = entry.name.toLowerCase()
        return lowerEntry.endsWith('.md') || lowerEntry.endsWith('.txt')
      },
    })
    if (filterErr) {
      throw filterErr
    }
    let totalBytes = 0
    const candidates: Array<{ name: string; bytes: Uint8Array }> = []
    for (const [entryPath, data] of Object.entries(entries)) {
      if (!isSafeZipEntryPath(entryPath)) {
        throw new Error(`Unsafe zip entry path blocked: ${entryPath}`)
      }
      if (entryPath.endsWith('/')) continue
      totalBytes += data.byteLength
      if (totalBytes > MAX_ZIP_UNCOMPRESSED_BYTES) {
        throw new Error('ZIP extracted content exceeds 2 MB limit')
      }
      const lowerEntry = entryPath.toLowerCase()
      if (lowerEntry.endsWith('.md') || lowerEntry.endsWith('.txt')) {
        candidates.push({ name: entryPath, bytes: data })
      }
    }
    if (candidates.length === 0) {
      throw new Error('No .md or .txt skill file found in ZIP archive')
    }
    candidates.sort((a, b) => {
      const aSkill = a.name.toLowerCase().includes('skill') ? 0 : 1
      const bSkill = b.name.toLowerCase().includes('skill') ? 0 : 1
      return aSkill - bSkill || a.name.localeCompare(b.name)
    })
    return {
      filename: candidates[0].name,
      rawText: strFromU8(candidates[0].bytes),
    }
  }
  const text = await file.text()
  return { filename: file.name, rawText: text }
}
