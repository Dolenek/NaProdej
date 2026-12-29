import { z } from 'zod/mini'
import { validProfile } from './protocol.ts'

// Only the room server accepts untyped JSON. The browser imports Packet as a type.
const identity = z
  .object({
    name: z.string().check(z.trim()),
    avatar: z.int(),
  })
  .check(z.refine(validProfile))
const peerId = z.string().check(z.minLength(1), z.maxLength(40))
export const incoming = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('open'),
    version: z.int(),
    profile: identity,
    code: z.optional(z.string().check(z.regex(/^\d{6}$/))),
    token: z.optional(z.string().check(z.length(48))),
  }),
  z.object({ op: z.literal('lock'), locked: z.boolean() }),
  z.object({ op: z.literal('remove'), id: peerId, reason: z.enum(['removed', 'full', 'started']) }),
  z.object({ op: z.literal('leave') }),
])
export type Packet = z.infer<typeof incoming>
