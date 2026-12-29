import type { Command, TableView } from '../game/table.ts'
import type { TurnUpdate } from './updates.ts'

export const VERSION = 4
export const protocolPath = '/socket'
export type Profile = { name: string; avatar: number }

// Both callers trim the name before checking the shared display constraints.
export function validProfile({ name, avatar }: Profile) {
  return (
    name.length <= 18 &&
    /^[^\p{Cc}\p{Cf}]+$/u.test(name) &&
    Number.isInteger(avatar) &&
    avatar >= 0 &&
    avatar <= 5
  )
}

export type PeerInfo = Profile & { id: string }
export type Failure =
  | 'notFound'
  | 'expired'
  | 'started'
  | 'full'
  | 'closed'
  | 'removed'
  | 'duplicate'
  | 'invalid'
  | 'version'
  | 'busy'
  | 'unavailable'
  | 'storage'
export interface Ticket {
  token: string
  code: string
  id: string
}

export type Notification =
  | {
      op: 'welcome'
      ticket: Ticket
      peers: PeerInfo[]
      stun: string[]
      hostRemaining: number | null
    }
  | { op: 'joined'; peer: PeerInfo }
  | { op: 'left'; id: string; permanent: boolean }
  | { op: 'error'; reason: Failure }

export type GameMessage =
  | { type: 'play'; command: Command }
  | { type: 'state'; view: TableView; sentAt: number }
  | (TurnUpdate & { accepted?: string })
  | { type: 'ack'; id: string; ok: boolean }
  | { type: 'sync' }
