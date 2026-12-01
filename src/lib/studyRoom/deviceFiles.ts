// The Study Room's PDFs, kept on this device only (IndexedDB), never uploaded.
// Kept per account (key = user id + the PDF's fingerprint), so on a shared iPad one member never sees another's files.
// Its own database, apart from the offline question bank, so clearing one never touches the other.

const DB_NAME = 'projectrmt-study-room'
const STORE = 'files'

export type DeviceFile = {
  /** the PDF's bytes */
  data: Blob
  /** a small picture of page 1, or null */
  cover: string | null
  savedAt: string
}

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  dbPromise.catch(() => {
    dbPromise = null
  })
  return dbPromise
}

function keyOf(userId: string, fingerprint: string) {
  return `${userId}:${fingerprint}`
}

function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode)
        const request = action(tx.objectStore(STORE))
        // Resolve when the transaction is done (for writes, that's when it is really saved).
        tx.oncomplete = () => resolve(request.result)
        tx.onerror = () => reject(tx.error ?? request.error)
        tx.onabort = () => reject(tx.error ?? new Error('aborted'))
      }),
  )
}

/** Saves a PDF on this device. Throws when it can't be saved (most often: the device is full). */
export async function saveDeviceFile(userId: string, fingerprint: string, file: Omit<DeviceFile, 'savedAt'>): Promise<void> {
  const saved: DeviceFile = { ...file, savedAt: new Date().toISOString() }
  await run('readwrite', (store) => store.put(saved, keyOf(userId, fingerprint)))
  void askToKeepFiles()
}

/** The PDF saved on this device, or null (never added here, or the browser cleared it). Never throws. */
export async function getDeviceFile(userId: string, fingerprint: string): Promise<DeviceFile | null> {
  try {
    const value = await run<DeviceFile | undefined>('readonly', (store) => store.get(keyOf(userId, fingerprint)))
    return value && value.data instanceof Blob ? value : null
  } catch {
    return null
  }
}

/** The fingerprints of her PDFs that are on this device. Never throws (empty when storage isn't available). */
export async function deviceFingerprints(userId: string): Promise<Set<string>> {
  try {
    const keys = await run<IDBValidKey[]>('readonly', (store) => store.getAllKeys())
    const prefix = `${userId}:`
    return new Set(keys.filter((k): k is string => typeof k === 'string' && k.startsWith(prefix)).map((k) => k.slice(prefix.length)))
  } catch {
    return new Set()
  }
}

/** The covers of her PDFs on this device, by fingerprint (for the shelf, without loading the PDFs). */
export async function deviceCovers(userId: string, fingerprints: readonly string[]): Promise<Map<string, string>> {
  const covers = new Map<string, string>()
  for (const fp of fingerprints) {
    const file = await getDeviceFile(userId, fp)
    if (file?.cover) covers.set(fp, file.cover)
  }
  return covers
}

/** Removes a PDF from this device. Quiet if it isn't there. */
export async function deleteDeviceFile(userId: string, fingerprint: string): Promise<void> {
  try {
    await run('readwrite', (store) => store.delete(keyOf(userId, fingerprint)))
  } catch {
    // nothing to remove, or storage unavailable
  }
}

/**
 * Asks the browser to keep the saved PDFs even when space runs low or the app isn't opened for a while.
 * Safari grants it mostly to apps added to the Home Screen; elsewhere it may say no, which is fine.
 */
export async function askToKeepFiles(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false
    if (await navigator.storage.persisted()) return true
    return await navigator.storage.persist()
  } catch {
    return false
  }
}
