export type StorageFailureStage = 'hydrate' | 'write'

export interface StorageFailure {
  reason: unknown
  stage: StorageFailureStage
}

let pendingFailure: StorageFailure | null = null
let writeFailureActive = false

export function reportStorageFailure(
  reason: unknown,
  stage: StorageFailureStage
): void {
  if (typeof window === 'undefined') return
  if (stage === 'write') {
    if (writeFailureActive) return
    writeFailureActive = true
  }
  pendingFailure = { reason, stage }
  window.dispatchEvent(
    new CustomEvent('llm-demo:storage-error', { detail: reason })
  )
}

export function noteStorageWriteSuccess(): void {
  writeFailureActive = false
}

export function takePendingStorageFailure(): StorageFailure | null {
  const failure = pendingFailure
  pendingFailure = null
  return failure
}

export function peekPendingStorageFailure(): StorageFailure | null {
  return pendingFailure
}

export function clearPendingStorageFailure(): void {
  pendingFailure = null
}
