import { describe, expect, it } from 'vitest'

import {
  isAcceptedUpload,
  partitionUploads,
  uploadExtension,
} from '../upload-accept'

const file = (name: string, type = '') => ({ name, type })

describe('upload accept guard', () => {
  it('accepts supported documents with an empty MIME by extension', () => {
    expect(isAcceptedUpload(file('notes.txt'), 'document')).toBe(true)
    expect(isAcceptedUpload(file('BRIEF.PDF'), 'document')).toBe(true)
    expect(isAcceptedUpload(file('sheet.xlsx'), 'all')).toBe(true)
  })

  it('rejects unknown .bin even when it looks like a document', () => {
    expect(isAcceptedUpload(file('payload.bin'), 'document')).toBe(false)
    expect(isAcceptedUpload(file('payload.bin'), 'all')).toBe(false)
    expect(isAcceptedUpload(file('payload.bin', 'text/plain'), 'all')).toBe(
      false
    )
  })

  it('keeps the valid text file when the same batch contains .bin', () => {
    const groups = partitionUploads(
      [file('payload.bin'), file('notes.txt'), file('photo.png', 'image/png')],
      'all'
    )
    expect(groups.accepted.map((item) => item.name)).toEqual([
      'notes.txt',
      'photo.png',
    ])
    expect(groups.rejected.map((item) => item.name)).toEqual(['payload.bin'])
  })

  it('checks media by MIME and documents by extension', () => {
    expect(isAcceptedUpload(file('scene.png', 'image/png'), 'image')).toBe(true)
    expect(isAcceptedUpload(file('scene.png', 'image/png'), 'document')).toBe(
      false
    )
    expect(isAcceptedUpload(file('clip.mp4', 'video/mp4'), 'video')).toBe(true)
    expect(isAcceptedUpload(file('voice.mp3', 'audio/mpeg'), 'audio')).toBe(
      true
    )
  })

  it('normalizes file extensions', () => {
    expect(uploadExtension('a.TXT')).toBe('.txt')
    expect(uploadExtension('no-extension')).toBe('')
  })
})
