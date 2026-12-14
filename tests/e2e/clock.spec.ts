import { advance, currentPlayer, expect, fits, humanRoom, start, test } from './people'

test('only the active bidder gets a warning and the host resolves expired turns', async ({
  person,
}) => {
  const players = await Promise.all([
    person(),
    person({ relay: true }),
    person({ screen: 'phone' }),
  ])
  const [host, seller, other] = players
  await Promise.all(players.map((p) => p.clock.install()))
  await humanRoom(players)
  await start(players)
  const first = await currentPlayer(players)
  const lowest = await first.locator('.market .property-rank').first().innerText()
  await first.emulateMedia({ reducedMotion: 'no-preference' })
  await first.setViewportSize({ width: 320, height: 568 })
  await expect(first.getByRole('timer')).toHaveText(/0:(30|29)/)
  await expect(first.locator('.turn-clock.urgent')).toHaveCount(0)
  await Promise.all(players.map((p) => p.clock.fastForward(25_000)))
  await expect(first.locator('.turn-clock.urgent')).toHaveText(/0:0[45]/)
  const animation = () =>
    first.locator('.app').evaluate((el) => getComputedStyle(el, '::after').animationName)
  expect(await animation()).toBe('turn-warning')
  for (const p of players) {
    if (p !== first) await expect(p.locator('.turn-clock.urgent')).toHaveCount(0)
  }
  await fits(first)
  await first.emulateMedia({ reducedMotion: 'reduce' })
  expect(await animation()).toBe('none')
  await host.clock.fastForward(5000)
  await expect(first.locator('.seat.me .seat-status')).toHaveText(lowest)
  await expect(first.locator('.turn-clock.urgent')).toHaveCount(0)
  await expect(first.getByRole('timer')).toHaveText(/0:(30|29)/)

  // Only the host's clock moves forward from here, including on the guests' turns.
  for (let round = 1; round <= 10; round++) {
    if (round > 1) await host.clock.fastForward(30_000)
    await host.clock.fastForward(30_000)
    await expect(host.getByTestId('reveal')).toBeVisible()
    await expect(host.getByRole('timer')).toHaveCount(0)
    await advance(host)
  }
  const cards = seller.getByTestId('hand-card')
  await cards.last().click()
  const locked = await cards.last().locator('.property-rank').innerText()
  const cheapest = await other
    .getByTestId('hand-card')
    .first()
    .locator('.property-rank')
    .innerText()
  await other.getByTestId('hand-card').last().click()
  await host.clock.fastForward(25_000)
  await seller.getByTestId('sell').click()
  await expect(host.locator('.seat .lucide-circle-check')).toHaveCount(1)
  await expect(host.locator('.turn-clock.urgent')).toHaveText(/0:0[45]/)
  await expect(seller.locator('.turn-clock.urgent')).toHaveCount(0)
  await host.clock.fastForward(5000)
  await expect(seller.locator('.trade.own .property-rank')).toHaveText(locked)
  await expect(other.locator('.trade.own .property-rank')).toHaveText(cheapest)
})
