import { z } from 'zod'
import type { TableView } from '../game/table.ts'
import type { TurnUpdate } from './updates.ts'

export const VERSION = 1
export const protocolPath = '/socket'
export const identity = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(18)
    .regex(/^[^\p{Cc}\p{Cf}]+$/u),
  avatar: z.int().min(0).max(5),
})
const peerId = z.string().min(1).max(40)
export const incoming = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('open'),
    version: z.int(),
    profile: identity,
    code: z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
    token: z.string().length(48).optional(),
  }),
  z.object({
    op: z.literal('send'),
    to: peerId,
    route: z.enum(['signal', 'relay', 'fallback']),
    data: z.string().max(24576),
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
  | { op: 'receive'; from: string; route: 'signal' | 'relay' | 'fallback'; data: string }
  | { op: 'error'; reason: Failure }

export const command = z.object({
  id: z.string().min(1).max(64),
  match: z.int().positive(),
  revision: z.int().nonnegative(),
  round: z.int().positive(),
  move: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('bid'), amount: z.int().min(1).max(28) }),
    z.object({ kind: z.literal('pass') }),
    z.object({ kind: z.literal('sell'), home: z.int().min(1).max(30) }),
  ]),
})
export type GameMessage =
  | { type: 'play'; command: z.infer<typeof command> }
  | { type: 'state'; view: TableView; sentAt: number }
  | (TurnUpdate & { sentAt: number })
  | { type: 'ack'; id: string; ok: boolean }
  | { type: 'sync' }
