import {
  advance,
  create,
  currentPlayer,
  expect,
  humanRoom,
  join,
  leave,
  move,
  start,
  test,
} from './people'

test('a guest can restart its command counter and repeat a packet without a second bid', async ({
  person,
}) => {
  const players = await Promise.all([
    person({ relay: true }),
    person({ relay: true }),
    person({ relay: true }),
  ])
  const [host, guest] = players
  await guest.addInitScript(() => {
    let repeat = false
    window.addEventListener('repeat-command', () => {
      repeat = true
    })
    const send = WebSocket.prototype.send
    WebSocket.prototype.send = function (data) {
      send.call(this, data)
      if (repeat && typeof data !== 'string') {
        repeat = false
        send.call(this, data)
      }
    }
  })
  await humanRoom(players)
  await start(players)
  for (let i = 0; i < 2 && (await currentPlayer(players)) !== guest; i++) await move(players, 'bid')
  expect((await currentPlayer(players)) === guest).toBe(true)
  await move(players, 'bid')
  await guest.reload()
  await expect(guest.getByTestId('board')).toHaveAttribute('data-seat', '1')
  await expect(host.locator('.pause')).toHaveCount(0)
  await move(players, 'bid')
  await move(players, 'bid')
  expect((await currentPlayer(players)) === guest).toBe(true)
  await guest.evaluate(() => window.dispatchEvent(new Event('repeat-command')))
  await move(players, 'bid')
  expect((await currentPlayer(players)) === players[2]).toBe(true)
  await move(players, 'pass')
  await move(players, 'bid')
  await expect(guest.getByTestId('bid')).toBeEnabled()
  await expect(guest.getByRole('alert')).toHaveCount(0)
})

test('a guest missing a reveal recovers its private hand before the next bid', async ({
  person,
}) => {
  const players = await Promise.all([
    person({ relay: true }),
    person({ relay: true }),
    person({ relay: true }),
  ])
  const [host, ...guests] = players
  for (const guest of guests)
    await guest.addInitScript(() => {
      const Native = window.WebSocket
      window.WebSocket = class extends Native {
        constructor(...args: ConstructorParameters<typeof WebSocket>) {
          super(...args)
          let skip = false
          window.addEventListener('skip-reveal', () => {
            skip = true
          })
          this.addEventListener('message', (event) => {
            if (skip && event.data instanceof ArrayBuffer) {
              skip = false
              event.stopImmediatePropagation()
            }
          })
        }
      }
    })
  await humanRoom(players)
  await start(players)
  await move(players, 'pass')
  const actor = await currentPlayer(players)
  const observer = guests.find((p) => p !== actor)!
  await expect(observer.getByTestId('market').locator('[data-home]')).toHaveCount(2)
  await observer.evaluate(() => window.dispatchEvent(new Event('skip-reveal')))
  await move(players, 'pass')
  await expect(host.getByTestId('reveal')).toBeVisible()
  await expect(observer.getByTestId('reveal')).toHaveCount(0)
  const awarded = await host.locator('.seat-status').nth(players.indexOf(observer)).innerText()
  await advance(host)
  await expect(observer.getByTestId('board')).toHaveAttribute('data-round', '2')
  await expect(observer.locator('.market .property-rank')).toHaveText(
    await host.locator('.market .property-rank').allTextContents(),
  )
  await observer.getByTestId('wallet').click()
  await expect(observer.locator('.wallet-view .property-rank')).toHaveText(awarded)
  await observer.keyboard.press('Escape')
  await move(players, 'bid')
  await expect(observer.locator('.seat-status')).toHaveText(
    await host.locator('.seat-status').allTextContents(),
  )
  await expect(observer.getByRole('alert')).toHaveCount(0)
})

for (const dropped of ['command', 'receipt'] as const) {
  test(`an in-flight bid survives WebRTC losing its ${dropped} before fallback`, async ({
    person,
  }) => {
    const players = await Promise.all([person(), person(), person()])
    const [host, guest] = players
    await guest.addInitScript((dropped) => {
      let armed = false
      window.addEventListener('drop-next', () => {
        armed = true
      })
      if (dropped === 'receipt') {
        const Native = window.RTCPeerConnection
        window.RTCPeerConnection = class extends Native {
          constructor(config?: RTCConfiguration) {
            super(config)
            this.addEventListener('datachannel', ({ channel }) => {
              channel.addEventListener('message', (e) => {
                if (!armed) return
                armed = false
                e.stopImmediatePropagation()
                document.documentElement.dataset.dropped = dropped
                channel.close()
              })
            })
          }
        }
      } else {
        const send = RTCDataChannel.prototype.send
        RTCDataChannel.prototype.send = function (this: RTCDataChannel, data: ArrayBuffer) {
          if (armed) {
            armed = false
            document.documentElement.dataset.dropped = dropped
            queueMicrotask(() => this.close())
            return
          }
          Reflect.apply(send, this, [data])
        } as typeof send
      }
    }, dropped)
    await humanRoom(players)
    await expect(host.locator('[data-route=direct]')).toHaveCount(2)
    await start(players)
    for (let i = 0; i < 2 && (await currentPlayer(players)) !== guest; i++)
      await move(players, 'bid')
    expect((await currentPlayer(players)) === guest).toBe(true)
    await guest.evaluate(() => window.dispatchEvent(new Event('drop-next')))
    await guest.getByTestId('bid').click()
    // The guest must recover without waiting for the 6.5 second command timeout.
    await expect(guest.locator('html')).toHaveAttribute('data-dropped', dropped)
    await expect(host.locator('.seat').nth(2)).toHaveClass(/active/, { timeout: 3000 })
    await expect(guest.getByTestId('auction')).toHaveCount(0, { timeout: 3000 })
    await move(players, 'bid')
    await move(players, 'bid')
    await expect(guest.getByTestId('bid')).toBeEnabled({ timeout: 2500 })
    await expect(guest.getByRole('alert')).toHaveCount(0)
    await expect(guest.locator('.seat-status')).toHaveText(
      await host.locator('.seat-status').allTextContents(),
    )
  })
}

test('mixed room switches just one failed WebRTC link to relay', async ({ person }) => {
  const host = await person()
  const a = await person({ screen: 'phone' })
  const b = await person({ screen: 'tablet' })
  await a.addInitScript(() => {
    const Native = window.RTCPeerConnection
    window.RTCPeerConnection = class extends Native {
      constructor(config?: RTCConfiguration) {
        super(config)
        window.addEventListener('drop-call', () => this.close(), { once: true })
      }
    }
  })
  const players = [host, a, b]
  await humanRoom(players)
  await expect(host.locator('[data-route=direct]')).toHaveCount(2)
  await a.evaluate(() => window.dispatchEvent(new Event('drop-call')))
  await expect(a.locator('[data-route=relay]')).toBeVisible()
  await expect(host.locator('[data-route=relay]')).toHaveCount(1)
  await expect(host.locator('[data-route=direct]')).toHaveCount(1)
  await start(players)
  for (const _ of players) await move(players, 'bid')
  for (const p of players) await expect(p.locator('.seat-status')).toHaveText([/\$/, /\$/, /\$/])
})

test('guest and host recover their seats and the very same auction', async ({ person }) => {
  const [host, a, b] = await Promise.all([
    person(),
    person({ relay: true }),
    person({ screen: 'phone' }),
  ])
  const players = [host, a, b]
  const code = await humanRoom(players)
  await start(players)
  await move(players, 'bid')
  const cards = await host.locator('.market .property-rank').allTextContents()
  const turn = await host.locator('.seat.active strong').innerText()
  const invite = host.url()
  await a.goto('about:blank')
  await expect(host.locator('.pause')).toBeVisible()
  await expect(b.locator('.pause')).toBeVisible()
  await a.goto(invite)
  await expect(a.getByTestId('board')).toHaveAttribute('data-seat', '1')
  await expect(host.locator('.pause')).toBeHidden()
  await host.goto('about:blank')
  for (const guest of [a, b])
    await expect(guest.getByRole('status')).toContainText('Čekáme na hostitele')
  await host.goto(invite)
  for (const p of players) {
    await expect(p.getByTestId('board')).toBeVisible()
    await expect(p.locator('.pause')).toHaveCount(0)
    await expect(p.locator('.seat.active strong')).toHaveText(turn)
    await expect(p.locator('.market .property-rank')).toHaveText(cards)
  }
  await move(players, 'pass')
  const newcomer = await person()
  await join(newcomer, code, 'Eva')
  await expect(newcomer.getByRole('alert')).toContainText('Partie už běží')
  await leave(host)
  for (const p of [a, b]) await expect(p.getByRole('alert')).toHaveText(/Hostitel ukončil/)
})

test('a sealed choice survives both players reconnecting and pays out exactly once', async ({
  person,
}) => {
  const players = await Promise.all([person(), person({ relay: true }), person()])
  const [host, seller, other] = players
  await humanRoom(players)
  await start(players)
  for (let i = 0; i < 10; i++) {
    await move(players, 'pass')
    await move(players, 'pass')
    await advance(host)
  }
  const hand = seller.getByTestId('hand-card')
  await expect(hand).toHaveCount(10)
  const chosen = await hand.nth(3).locator('[data-home]').getAttribute('data-home')
  const checks = await host.locator('[data-check]').allTextContents()
  await hand.nth(3).click()
  await seller.getByTestId('sell').click()
  await expect(host.locator('.seat .lucide-circle-check')).toHaveCount(1)

  const invite = host.url()
  await host.goto('about:blank')
  await expect(other.getByRole('status')).toContainText('Čekáme na hostitele')
  await host.goto(invite)
  await expect(host.locator('.seat .lucide-circle-check')).toHaveCount(1)
  await expect(host.locator('.pause')).toHaveCount(0)
  await seller.reload()
  await expect(seller.locator('.hand-card[aria-pressed=true] [data-home]')).toHaveAttribute(
    'data-home',
    chosen!,
  )
  await expect(seller.getByTestId('sell')).toBeDisabled()
  await expect(seller.getByTestId('hand-card').first()).toBeDisabled()
  for (const p of [host, other]) {
    await expect(p.locator('.pause')).toHaveCount(0)
    await expect(p.locator('.seat .lucide-circle-check')).toHaveCount(1)
    await expect(p.locator('.card-back')).toHaveCount(0)
    await expect(p.locator('[data-check]')).toHaveText(checks)
  }
  for (const p of [host, other]) {
    await p.getByTestId('hand-card').first().click()
    await p.getByTestId('sell').click()
  }
  await expect(seller.locator('.trade.own [data-home]')).toHaveAttribute('data-home', chosen!)
  await expect(host.locator('.trade')).toHaveCount(3)
  await advance(host)
  await expect(hand).toHaveCount(9)
  await expect(seller.locator('.hand [data-home="' + chosen + '"]')).toHaveCount(0)
  await seller.getByTestId('wallet').click()
  await expect(seller.locator('.check-list span')).toHaveCount(1)
})

test('replace an absent guest after one minute and refuse the old ticket', async ({ person }) => {
  const players = await Promise.all([person(), person(), person({ relay: true })])
  const [host, , guest] = players
  await humanRoom(players)
  await start(players)
  const invite = guest.url()
  await guest.goto('about:blank')
  const pause = host.locator('.pause')
  await expect(pause).toBeVisible()
  await expect(pause.getByText('Nahradit do konce hry')).toHaveCount(0)
  await host.clock.setFixedTime(new Date(Date.now() + 61_000))
  await pause.getByText('Nahradit do konce hry').click()
  await expect(host.getByRole('dialog')).toContainText('už se do této partie nevrátí')
  await host.getByTestId('confirm-pause').click()
  await expect(pause).toBeHidden()
  await guest.goto(invite)
  await expect(guest.getByRole('alert')).toContainText('Platnost připojení vypršela')
  await expect(host.getByTestId('board')).toHaveAttribute('data-phase', 'buy')
})

test('menu shortcut and manual code restore the same seats without exposing a token', async ({
  person,
}) => {
  const players = await Promise.all([
    person({ screen: 'compact' }),
    person(),
    person({ relay: true }),
  ])
  const [host, a, b] = players
  const code = await humanRoom(players)
  await start(players)
  await host.goto('about:blank')
  await expect(a.getByRole('status')).toContainText('Čekáme na hostitele')
  await host.goto('/')
  await expect(host.getByTestId('resume')).toContainText(code)
  await host.getByTestId('resume').click()
  await expect(host.getByTestId('board')).toHaveAttribute('data-seat', '0')
  await expect(host.locator('.pause')).toHaveCount(0)
  await b.goto('about:blank')
  await expect(host.locator('.pause')).toBeVisible()
  await join(b, code, 'Ondra', false)
  await expect(b.getByTestId('board')).toHaveAttribute('data-seat', '2')
  expect(new URL(b.url()).hash).toBe('#room/' + code)
  await expect(host.locator('.pause')).toHaveCount(0)
  await leave(host)
  await expect(host.getByTestId('resume')).toHaveCount(0)
})

test('a guest can leave the lobby, a host can free seats and cap a table at six', async ({
  person,
}) => {
  const host = await person()
  const guest = await person()
  const code = await create(host)
  await expect(host.getByTestId('start')).toBeDisabled()
  await join(guest, code, 'Nela')
  await expect(host.getByTestId('lobby-player')).toHaveCount(2)
  await leave(guest)
  await expect(host.getByTestId('lobby-player')).toHaveCount(1)
  for (let i = 0; i < 5; i++) await host.getByTestId('add-bot').click()
  await expect(host.getByTestId('add-bot')).toHaveCount(0)
  await join(guest, code, 'Nela')
  await expect(guest.getByRole('alert')).toContainText('není místo')
  await host.getByRole('button', { name: 'Odebrat Max' }).click()
  await join(guest, code, 'Nela', false)
  await expect(guest.getByTestId('lobby-player')).toHaveCount(6)
  await host.getByRole('button', { name: 'Odebrat Nela' }).click()
  await expect(guest.getByRole('alert')).toContainText('Tvoje místo už není dostupné')
})
