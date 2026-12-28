import type { Table } from '../game/table'
import type { Profile, Ticket } from './protocol'
import { HOST, HOST_WAIT } from './constants'

// Wire format changes do not invalidate existing IndexedDB sessions.
const SAVE_VERSION = 1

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
      resolve(saved?.version === SAVE_VERSION ? saved : undefined)
    }
    request.onerror = () => reject(request.error)
  })
}

export async function writeSave(code: string, value?: Omit<Save, 'version'>) {
  // Snapshot before yielding so later actions cannot change a queued save.
  const snapshot = value ? structuredClone({ ...value, version: SAVE_VERSION }) : undefined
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

// Only a room code and timestamp go in the menu shortcut. Tickets stay in IndexedDB.
export function markRecent(code: string) {
  remember('recent', code + '/' + Date.now())
}

export function forgetRecent(code: string) {
  if (preference('recent').split('/')[0] === code) remember('recent', '')
}

export async function recentTable() {
  const [code, seen] = preference('recent').split('/')
  if (!code) return ''
  const save = await loadSave(code).catch(() => undefined)
  if (!save) return ''
  if (code === 'solo' && save.table?.game) return code
  const lifetime = save.ticket?.id === HOST ? HOST_WAIT : 24 * 60 * 60 * 1000
  return save.ticket?.code === code && Date.now() - Number(seen) < lifetime ? code : ''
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
