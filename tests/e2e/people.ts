import { test as base, expect } from '@playwright/test'
import type { Page } from '@playwright/test'

interface Screens {
  desktop: { width: number; height: number }
  tablet: { width: number; height: number }
  phone: { width: number; height: number }
  compact: { width: number; height: number }
}

const sizes: Screens = {
  desktop: { width: 1366, height: 768 },
  tablet: { width: 768, height: 1024 },
  phone: { width: 390, height: 844 },
  compact: { width: 360, height: 640 },
}
type Person = (options?: { screen?: keyof Screens; relay?: boolean }) => Promise<Page>

export const test = base.extend<{ person: Person }>({
  person: async ({ browser, baseURL }, use) => {
    const people: Page[] = []
    const errors: string[] = []
    await use(async ({ screen = 'desktop', relay = false } = {}) => {
      // Separate profiles own separate tickets, even on a single test machine.
      const page = await browser.newPage({
        baseURL,
        viewport: sizes[screen],
        reducedMotion: 'reduce',
      })
      people.push(page)
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('response', (r) => {
        if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
      })
      if (relay)
        await page.addInitScript(() => {
          Object.defineProperty(window, 'RTCPeerConnection', { value: undefined })
        })
      return page
    })
    await Promise.all(people.map((p) => p.context().close()))
    expect(errors).toEqual([])
  },
})

export { expect }

export async function create(host: Page, name = 'Kuba') {
  await host.goto('/')
  await host.locator('#nickname').fill(name)
  await host.getByTestId('create').click()
  const code = await host.getByTestId('room-code').innerText()
  expect(code).toMatch(/^\d{6}$/)
  expect(host.url()).toContain('#room/' + code)
  return code
}

export async function join(page: Page, code: string, name: string, invite = true) {
  await page.goto(invite ? '/#room/' + code : '/')
  if (!invite) {
    await page.getByTestId('join-menu').click()
    await page.locator('#code').fill(code)
  }
  await expect(page.locator('#code')).toHaveValue(code)
  await page.locator('#nickname').fill(name)
  await page.getByTestId('join').click()
}

export async function leave(page: Page) {
  await page.locator('.toolbar nav button').last().click()
  await page.getByTestId('leave').click()
  await expect(page.getByTestId('create')).toBeVisible()
}

export async function fits(page: Page) {
  const { size, clipped } = await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(Array.from(document.images, (img) => img.decode()))
    const el = document.documentElement
    // A card can collapse to its border, or its price can overlap the next
    // column, without the page itself ever overflowing.
    const cards = document.querySelectorAll('.market > div, .hand-card')
    const labels = document.querySelectorAll('.trade-amount, .stepper output, .bid-controls .btn')
    const clipped = [
      ...Array.from(cards).filter((card) => card.clientWidth < 34),
      ...Array.from(labels).filter((label) => label.scrollWidth > label.clientWidth + 1),
    ].map((item) => item.textContent)
    return { size: { width: el.scrollWidth, height: el.scrollHeight }, clipped }
  })
  expect(size).toEqual(page.viewportSize())
  expect(clipped).toEqual([])
}

export async function humanRoom(pages: Page[], mode: 'classic' | 'shortage' = 'classic') {
  const [host, ...guests] = pages
  const code = await create(host)
  if (mode === 'shortage') await host.locator('.variant button').last().click()
  const names = ['Bára', 'Ondra', 'Julča', 'Čenda', 'Sofie']
  // Sequential joins keep order deterministic while peers negotiate their links.
  for (const [index, guest] of guests.entries()) {
    await join(guest, code, names[index], index !== 1)
    await expect(guest.getByTestId('lobby-player')).toHaveCount(index + 2)
  }
  await expect(host.getByTestId('lobby-player')).toHaveCount(pages.length)
  return code
}

export async function start(pages: Page[]) {
  await pages[0].getByTestId('start').click()
  await Promise.all(
    pages.map((p, i) => expect(p.getByTestId('board')).toHaveAttribute('data-seat', String(i))),
  )
}

export async function currentPlayer(pages: Page[]) {
  const i = await pages[0]
    .locator('.seat.active')
    .evaluate((el) => Array.from(el.parentElement!.children).indexOf(el))
  const player = pages[i]
  await expect(player.getByTestId('pass')).toBeEnabled()
  return player
}

export async function move(pages: Page[], kind: 'bid' | 'pass') {
  const player = await currentPlayer(pages)
  await player.getByTestId(kind).click()
  await expect(player.getByTestId('auction')).toHaveCount(0)
  await expect(pages[0].locator('.seat').nth(pages.indexOf(player))).not.toHaveClass(/active/)
}

export async function advance(host: Page) {
  const board = host.getByTestId('board')
  const before = await board.evaluate((el) => el.dataset.phase + '-' + el.dataset.round)
  await host.getByTestId('advance').click()
  await expect
    .poll(() => board.evaluate((el) => el.dataset.phase + '-' + el.dataset.round))
    .not.toBe(before)
}
