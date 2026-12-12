import type { Table } from '../game/table'
import type { Profile, Ticket } from './protocol'
import { VERSION } from './protocol'

interface Save {
  version: number
  profile: Profile
  ticket?: Ticket
  table?: Table
}

let connection: Promise<IDBDatabase> | undefined
function database() {
  if (!connection)
    connection = new Promise((resolve, reject) => {
      const req = indexedDB.open('naprodej', 1)
      req.onupgradeneeded = () => req.result.createObjectStore('sessions')
      req.onerror = () => reject(req.error)
      req.onsuccess = () => resolve(req.result)
    })
  return connection
}

export async function loadSave(code: string): Promise<Save | undefined> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const request = db.transaction('sessions').objectStore('sessions').get(code)
    request.onsuccess = () => {
      const saved: Save | undefined = request.result
      resolve(saved?.version === VERSION ? saved : undefined)
    }
    request.onerror = () => reject(request.error)
  })
}

export async function writeSave(code: string, value?: Omit<Save, 'version'>) {
  // Snapshot before yielding so later actions cannot change a queued save.
  const snapshot = value ? structuredClone({ ...value, version: VERSION }) : undefined
  const db = await database()
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('sessions', 'readwrite')
    const store = transaction.objectStore('sessions')
    if (snapshot) store.put(snapshot, code)
    else store.delete(code)
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}

export function preference(key: string, fallback = '') {
  try {
    return localStorage.getItem('naprodej.' + key) ?? fallback
  } catch {
    return fallback
  }
}

export function remember(key: string, value: string) {
  try {
    localStorage.setItem('naprodej.' + key, value)
  } catch {
    /* settings remain in memory */
  }
}

export function locationCode() {
  const match = location.hash.match(/^#(?:room\/)?(\d{6}|solo)$/)
  return match?.[1] ?? ''
}

export function openAt(code: string) {
  const hash = code === '' ? '' : code === 'solo' ? '#solo' : '#room/' + code
  history.replaceState(null, '', location.pathname + location.search + hash)
}

export function invite(code: string) {
  return location.origin + location.pathname + '#room/' + code
}
