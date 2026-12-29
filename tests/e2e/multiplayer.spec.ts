import type { Page } from '@playwright/test'
import { FALLBACK, SIGNAL, unpack, unpackTargets } from '../../src/net/frames'
import { advance, currentPlayer, expect, fits, humanRoom, move, start, test } from './people'

async function usage(pages: Page[]) {
  // Count each direction at every client. A forwarded message is counted once
  // on the server's input and once on its output. No HTTP, TCP or TLS headers.
  const bytes = { control: 0, relay: 0 }
  let relayFrames = 0
  const record =
    (host: boolean) =>
    ({ payload }: { payload: string | Buffer }) => {
      if (Buffer.isBuffer(payload)) {
        const frame = host ? unpackTargets(payload) : unpack(payload, false)
        if (!frame) throw new Error('Malformed WebSocket frame')
        const tag = frame.data[0]
        if (tag === SIGNAL || tag === FALLBACK) bytes.control += payload.byteLength
        else {
          bytes.relay += payload.byteLength
          relayFrames++
        }
        return
      }
      const { op, reason } = JSON.parse(payload)
      if (op === 'error') console.error('Room error:', reason)
      bytes.control += Buffer.byteLength(payload)
    }
  for (const p of pages)
    p.on('websocket', (ws) => {
      if (!ws.url().endsWith('/socket')) return
      const count = record(p === pages[0])
      ws.on('framesent', count)
      ws.on('framereceived', count)
    })
  await Promise.all(
    pages.map((page) =>
      page.addInitScript(() => {
        if (!window.RTCDataChannel) return
        const send = RTCDataChannel.prototype.send
        const encoder = new TextEncoder()
        RTCDataChannel.prototype.send = function (
          this: RTCDataChannel,
          data: string | ArrayBuffer,
        ) {
          const size = typeof data === 'string' ? encoder.encode(data).length : data.byteLength
          Reflect.apply(send, this, [data])
          window.directBytes = (window.directBytes ?? 0) + size
          window.directFrames = (window.directFrames ?? 0) + 1
        } as typeof send
      }),
    ),
  )
  return async () => {
    const sent = await Promise.all(
      pages.map((p) =>
        p.evaluate(() => ({
          size: window.directBytes ?? 0,
          count: window.directFrames ?? 0,
        })),
      ),
    )
    return {
      ...bytes,
      direct: sent.reduce((sum, n) => sum + n.size, 0),
      relayFrames,
      directFrames: sent.reduce((sum, n) => sum + n.count, 0),
    }
  }
}

declare global {
  interface Window {
    directBytes?: number
    directFrames?: number
  }
}

const games = [
  { size: 3, mode: 'classic', route: 'direct', rounds: 10, cards: 30 },
  { size: 3, mode: 'classic', route: 'relay', rounds: 10, cards: 30 },
  { size: 4, mode: 'classic', route: 'mixed', rounds: 7, cards: 28 },
  { size: 5, mode: 'shortage', route: 'mixed', rounds: 7, cards: 28 },
  { size: 6, mode: 'shortage', route: 'direct', rounds: 6, cards: 30 },
  { size: 6, mode: 'classic', route: 'relay', rounds: 5, cards: 30 },
] as const

for (const { size, mode, route, rounds, cards } of games) {
  test(size + ' seats · ' + mode + ' · ' + route, async ({ person }, info) => {
    const screens = ['desktop', 'compact', 'phone', 'tablet', 'desktop', 'phone'] as const
    const players = await Promise.all(
      screens.slice(0, size).map((screen, i) =>
        person({
          screen,
          relay: route === 'relay' || (route === 'mixed' && i === 1),
        }),
      ),
    )
    const host = players[0]
    const measure = await usage(players)
    await humanRoom(players, mode)
    const relays = route === 'relay' ? size - 1 : route === 'mixed' ? 1 : 0
    await expect(host.locator('[data-route=relay]')).toHaveCount(relays)
    await expect(host.locator('[data-route=direct]')).toHaveCount(size - relays - 1)
    await start(players)
    if (route === 'relay') {
      // Play the full three- and six-seat extremes with phones rotated mid-game.
      await Promise.all([
        host.setViewportSize({ width: 568, height: 320 }),
        players[1].setViewportSize({ width: 640, height: 360 }),
        players[2].setViewportSize({ width: 844, height: 390 }),
      ])
    }
    const seen = new Set<number>()
    for (let i = 1; i <= rounds; i++) {
      const market = host.getByTestId('market').locator('[data-home]')
      await expect(market).toHaveCount(size - (mode === 'shortage' ? 1 : 0))
      const ranks = await market.evaluateAll((els) =>
        els.map((el) => Number(el.getAttribute('data-home'))),
      )
      expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
      ranks.forEach((n) => seen.add(n))
      if (i === 1) {
        const opener = await currentPlayer(players)
        if (mode === 'shortage') {
          await expect(opener.getByTestId('pass-info')).toHaveText('Odstoupíš bez domu')
        }
        await opener.locator('.stepper button').last().click()
        await expect(opener.locator('output')).toContainText('2')
        await move(players, 'bid')
        await move(players, 'bid')
        await Promise.all(players.map(fits))
      }
      for (let j = 1; j < size; j++) await move(players, 'pass')
      await expect(host.getByTestId('reveal').locator('.trade')).toHaveCount(size)
      if (i === 1) await Promise.all(players.map(fits))
      await advance(host)
    }
    expect(seen.size).toBe(cards)
    let sales = 0
    let sold = 0
    while ((await host.getByTestId('board').getAttribute('data-phase')) === 'sell') {
      sales++
      expect(sales).toBeLessThanOrEqual(rounds)
      await Promise.all(
        players.map((p) =>
          expect(p.locator('[data-phase=sell]')).toHaveAttribute('data-round', String(sales)),
        ),
      )
      let offers: (string | null)[] | undefined
      if (!(await host.getByTestId('reveal').count())) {
        const sellers = (
          await Promise.all(
            players.map(async (p) => ((await p.getByTestId('hand-card').count()) ? p : null)),
          )
        ).filter((p): p is Page => !!p)
        expect(sellers.length).toBeGreaterThanOrEqual(2)
        const checks = host.getByTestId('market').locator('[data-check]')
        await expect(checks).toHaveCount(sellers.length)
        offers = await checks.evaluateAll((items) =>
          items.map((item) => item.getAttribute('data-check')),
        )
        await Promise.all(
          sellers.map(async (p) => {
            await expect(p.getByTestId('sell')).toBeDisabled()
            await p.getByTestId('hand-card').first().click()
          }),
        )
        if (sales === 1) {
          await Promise.all(players.map(fits))
          for (const p of players) {
            const statuses = p.locator('.seat-status > span')
            await expect(statuses).toHaveCount(size)
            expect(
              await statuses.evaluateAll((items) =>
                items.every((item) => {
                  const rect = item.getBoundingClientRect()
                  return item.textContent && rect.width > 0 && rect.height > 0
                }),
              ),
            ).toBe(true)
          }
          await sellers[0].getByTestId('hand-card').last().click()
          await sellers[0].getByTestId('sell').click()
          await expect(sellers[0].getByTestId('hand-card').first()).toBeDisabled()
          await expect(sellers[0].locator('.card-back')).toHaveCount(1)
          await expect(sellers[1].locator('.card-back')).toHaveCount(0)
          await expect(sellers[1].locator('.seat .lucide-circle-check')).toHaveCount(1)
          await expect(sellers[1].getByTestId('reveal')).toHaveCount(0)
        }
        // Confirm on different connections in the same round, with stale revisions.
        await Promise.all(
          sellers.slice(sales === 1 ? 1 : 0).map((p) => p.getByTestId('sell').click()),
        )
      }
      await expect(host.getByTestId('reveal')).toBeVisible()
      // The recap shows the highest sale first. Keep duplicates and void checks.
      if (offers) {
        const paid = await host
          .locator('[data-payout]')
          .evaluateAll((items) => items.map((item) => item.getAttribute('data-payout')))
        expect(paid).toEqual(offers.reverse())
      }
      if (sales === 1) {
        await Promise.all(
          players.map(async (p) => {
            await expect(p.getByTestId('reveal')).toBeVisible()
            await fits(p)
          }),
        )
      }
      sold += await host.getByTestId('reveal').locator('[data-home]').count()
      await advance(host)
    }
    expect(sold).toBe(cards)
    await Promise.all(players.map((p) => expect(p.getByTestId('score')).toHaveCount(size)))
    const rows = await host.getByTestId('score').allTextContents()
    for (const p of players.slice(1))
      expect(await p.getByTestId('score').allTextContents()).toEqual(rows)
    await Promise.all(players.map(fits))
    const bytes = await measure()
    if (route === 'direct') expect(bytes.relay).toBe(0)
    else expect(bytes.relay).toBeGreaterThan(0)
    if (route === 'relay') expect(bytes.direct).toBe(0)
    else expect(bytes.direct).toBeGreaterThan(0)
    // At least 25x below the measured JSON games, including lobby and acks.
    if (route === 'direct' && size === 3) {
      expect(bytes.direct).toBeLessThan(3400)
      expect(bytes.directFrames).toBeLessThan(190)
    }
    if (route === 'relay') {
      expect(bytes.relay).toBeLessThan(size === 3 ? 6500 : 13200)
      expect(bytes.relayFrames).toBeLessThan(size === 3 ? 350 : 635)
    }
    console.log(info.title, bytes)
    await info.attach('Network bytes and game frame counts', {
      body: JSON.stringify(bytes),
      contentType: 'application/json',
    })
    await host.getByTestId('rematch').click()
    await Promise.all(
      players.map((p) => expect(p.getByTestId('board')).toHaveAttribute('data-phase', 'buy')),
    )
  })
}
