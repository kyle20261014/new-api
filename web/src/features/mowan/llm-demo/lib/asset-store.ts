const DB_NAME = 'mowan-llm-demo'
const STORE = 'asset-blobs'

let dbPromise: Promise<IDBDatabase | null> | null = null

function openDatabase(version?: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request =
      version === undefined
        ? indexedDB.open(DB_NAME)
        : indexedDB.open(DB_NAME, version)
    let settled = false
    const fail = (error: unknown) => {
      if (settled) return
      settled = true
      reject(error)
    }

    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
    }
    request.onblocked = () => {
      request.transaction?.abort()
      fail(
        new Error(
          'Asset database upgrade is blocked; close other tabs and retry.'
        )
      )
    }
    request.onsuccess = () => {
      if (settled) {
        request.result.close()
        return
      }
      settled = true
      resolve(request.result)
    }
    request.onerror = () =>
      fail(request.error ?? new Error('IndexedDB open failed.'))
  })
}

function watchVersionChange(db: IDBDatabase): void {
  db.onversionchange = () => {
    db.close()
    dbPromise = null
  }
}

async function openRequiredStore(): Promise<IDBDatabase> {
  const db = await openDatabase()
  if (db.objectStoreNames.contains(STORE)) {
    watchVersionChange(db)
    return db
  }

  const nextVersion = db.version + 1
  db.close()
  const upgraded = await openDatabase(nextVersion)
  if (!upgraded.objectStoreNames.contains(STORE)) {
    upgraded.close()
    throw new Error('Asset database is missing its required object store.')
  }
  watchVersionChange(upgraded)
  return upgraded
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (dbPromise) return dbPromise
  dbPromise = openRequiredStore().catch((cause: unknown) => {
    dbPromise = null
    throw new Error('Failed to open the asset database.', { cause })
  })
  return dbPromise
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T | null> {
  const db = await openDb()
  if (!db) return null
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const request = run(tx.objectStore(STORE))
    let result: T | null = null
    request.onsuccess = () => {
      result = request.result ?? null
    }
    request.onerror = () =>
      reject(request.error ?? new Error('IndexedDB request failed.'))
    tx.onerror = () =>
      reject(tx.error ?? new Error('IndexedDB transaction failed.'))
    tx.onabort = () =>
      reject(tx.error ?? new Error('IndexedDB transaction aborted.'))
    tx.oncomplete = () => resolve(result)
  })
}

export async function saveAssetBlob(id: string, blob: Blob): Promise<void> {
  const result = await withStore('readwrite', (store) => store.put(blob, id))
  if (result === null) {
    throw new Error('IndexedDB is not available in this browser.')
  }
}

export async function loadAssetBlob(id: string): Promise<Blob | null> {
  const value = await withStore<Blob | undefined>('readonly', (store) =>
    store.get(id)
  )
  return value ?? null
}

export async function deleteAssetBlob(id: string): Promise<void> {
  await withStore('readwrite', (store) => store.delete(id))
}

export const removeAssetBlob = deleteAssetBlob

export async function clearAssetBlobs(): Promise<void> {
  await withStore('readwrite', (store) => store.clear())
}

export async function assetObjectUrl(id: string): Promise<string | null> {
  const blob = await loadAssetBlob(id)
  return blob ? URL.createObjectURL(blob) : null
}

export async function hydrateAssetUrls(
  updateAssetUrl: (assetId: string, url: string) => void,
  assets: { id: string; source: string; url?: string; text?: string }[]
): Promise<void> {
  for (const asset of assets) {
    if (asset.source !== 'upload' || asset.text) continue
    let url: string | null = null
    try {
      url = await assetObjectUrl(asset.id)
      if (url) updateAssetUrl(asset.id, url)
    } catch {
      if (url) URL.revokeObjectURL(url)
      // Keep the last persisted URL if the blob is missing; the UI shows the
      // asset metadata and can still delete it.
    }
  }
}
