import { hash } from 'node:crypto'
import { readFileSync } from 'node:fs'

// Build and server agree on the exact immutable URLs. The original, unversioned
// paths still work for older tabs, and changing one card only invalidates that card.
export function estateImages(root: string) {
  return Array.from({ length: 30 }, (_, i) => {
    const path = `/art/${i + 1}.webp`
    const version = hash('sha256', readFileSync(root + path), 'base64url').slice(0, 12)
    return `${path}?v=${version}`
  })
}
