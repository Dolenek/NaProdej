import { advance, currentPlayer, expect, fits, humanRoom, move, start, test } from './people'

for (const mode of ['classic', 'shortage'] as const) {
  test('cash, refund and a winning all-in bid · ' + mode, async ({ person }) => {
    const players = await Promise.all([person(), person({ relay: true }), person()])
    const host = players[0]
    await humanRoom(players, mode)
    await start(players)
    const [lowest, next] = await host.locator('.market .property-rank').allTextContents()
    const first = await currentPlayer(players)
    await first.setViewportSize({ width: 568, height: 320 })
    const raise = first.getByRole('button', { name: 'Zvýšit nabídku' })
    for (let i = 1; i < 5; i++) await raise.click()
    await expect(first.locator('.bid-info')).toContainText('Přidáš 5 000 $ · zbude 23 000 $')
    await move(players, 'bid')
    await expect(first.getByTestId('wallet').locator('b')).toHaveText('23 000 $')
    const second = await currentPlayer(players)
    await expect(second.locator('output')).toHaveText('6 000 $')
    await move(players, 'bid')
    const winner = await currentPlayer(players)
    const plus = winner.getByRole('button', { name: 'Zvýšit nabídku' })
    for (let i = 7; i < 28; i++) await plus.click()
    await expect(winner.locator('output')).toHaveText('28 000 $')
    await expect(plus).toBeDisabled()
    await winner.setViewportSize({ width: 568, height: 320 })
    await fits(winner)
    await move(players, 'bid')

    await expect(first.getByTestId('bid')).toBeDisabled()
    await expect(first.getByTestId('pass')).toBeEnabled()
    await expect(first.getByTestId('pass-info')).toHaveText(
      mode === 'shortage'
        ? 'Odstoupíš bez domu · vrátí se ti 5 000 $'
        : 'Odstoupení · dům č. ' + lowest + ' · zaplatíš 3 000 $, zpět 2 000 $',
    )
    await fits(first)
    await move(players, 'pass')
    await expect(first.getByTestId('wallet').locator('b')).toHaveText(
      mode === 'shortage' ? '28 000 $' : '25 000 $',
    )
    await expect(first.locator('.seat.me .seat-status')).toHaveText(
      mode === 'shortage' ? 'Bez domu' : lowest,
    )
    const secondHome = mode === 'shortage' ? lowest : next
    await expect(second.getByTestId('pass-info')).toHaveText(
      'Odstoupení · dům č. ' + secondHome + ' · zaplatíš 3 000 $, zpět 3 000 $',
    )
    await move(players, 'pass')
    await expect(second.locator('.trade.own .property-rank')).toHaveText(secondHome)
    await expect(second.getByTestId('wallet').locator('b')).toHaveText('25 000 $')
    await expect(winner.locator('.trade.own .trade-amount')).toHaveText('−28 000 $')
    await fits(first)
    await advance(host)
    // The highest bidder opens the next auction even with an empty wallet.
    await expect(winner.getByTestId('wallet').locator('b')).toHaveText('0 $')
    await expect(winner.getByTestId('bid')).toBeDisabled()
    await expect(winner.getByTestId('pass')).toBeEnabled()
    await move(players, 'pass')
  })
}
