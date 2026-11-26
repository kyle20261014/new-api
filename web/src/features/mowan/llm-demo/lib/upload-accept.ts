export type UploadAccept =
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'text'
  | 'all'

export const DOCUMENT_EXTENSIONS = [
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.txt',
  '.md',
] as const

export function uploadExtension(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot >= 0 ? name.slice(dot).toLowerCase() : ''
}

export function isAcceptedUpload(
  file: Pick<File, 'name' | 'type'>,
  accept: UploadAccept
): boolean {
  const mime = file.type.toLowerCase()
  const document = (DOCUMENT_EXTENSIONS as readonly string[]).includes(
    uploadExtension(file.name)
  )
  if (accept === 'document' || accept === 'text') return document
  if (accept === 'image') return mime.startsWith('image/')
  if (accept === 'video') return mime.startsWith('video/')
  if (accept === 'audio') return mime.startsWith('audio/')
  return (
    mime.startsWith('image/') ||
    mime.startsWith('video/') ||
    mime.startsWith('audio/') ||
    document
  )
}

export function partitionUploads<T extends Pick<File, 'name' | 'type'>>(
  files: T[],
  accept: UploadAccept
): { accepted: T[]; rejected: T[] } {
  return files.reduce(
    (groups, file) => {
      groups[isAcceptedUpload(file, accept) ? 'accepted' : 'rejected'].push(
        file
      )
      return groups
    },
    { accepted: [] as T[], rejected: [] as T[] }
  )
}
