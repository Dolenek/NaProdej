import { z } from 'zod/mini'
import type { TableView } from '../game/table.ts'
import type { TurnUpdate } from './updates.ts'

export const VERSION = 2
export const protocolPath = '/socket'
export const identity = z.object({
  name: z.string().check(z.trim(), z.minLength(1), z.maxLength(18), z.regex(/^[^\p{Cc}\p{Cf}]+$/u)),
  avatar: z.int().check(z.gte(0), z.lte(5)),
})
const peerId = z.string().check(z.minLength(1), z.maxLength(40))
export const incoming = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('open'),
    version: z.int(),
    profile: identity,
    code: z.optional(z.string().check(z.regex(/^\d{6}$/))),
    token: z.optional(z.string().check(z.length(48))),
  }),
  z.object({
    op: z.literal('send'),
    to: peerId,
    route: z.enum(['signal', 'fallback']),
    data: z.string().check(z.maxLength(24576)),
  }),
  z.object({ op: z.literal('lock'), locked: z.boolean() }),
  z.object({ op: z.literal('remove'), id: peerId, reason: z.enum(['removed', 'full', 'started']) }),
  z.object({ op: z.literal('leave') }),
])
export type Packet = z.infer<typeof incoming>
export type Profile = z.infer<typeof identity>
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
  | { op: 'receive'; from: string; route: 'signal' | 'fallback'; data: string }
  | { op: 'error'; reason: Failure }

export const command = z.object({
  id: z.string().check(z.minLength(1), z.maxLength(64)),
  match: z.int().check(z.positive()),
  revision: z.int().check(z.nonnegative()),
  round: z.int().check(z.positive()),
  move: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('bid'), amount: z.int().check(z.gte(1), z.lte(28)) }),
    z.object({ kind: z.literal('pass') }),
    z.object({ kind: z.literal('sell'), home: z.int().check(z.gte(1), z.lte(30)) }),
  ]),
})
export type GameMessage =
  | { type: 'play'; command: z.infer<typeof command> }
  | { type: 'state'; view: TableView; sentAt: number }
  | (TurnUpdate & { sentAt: number })
  | { type: 'ack'; id: string; ok: boolean }
  | { type: 'sync' }
