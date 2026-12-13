import type { Page } from '@playwright/test'
import { advance, currentPlayer, expect, fits, humanRoom, move, start, test } from './people'

interface Cues {
  strikes: number
  audio: number[]
  gaps: number[]
}

// Observe the real Web Audio and Web Animations calls, without a test-only
// mode in the client or a race against a half-second animation.
async function observe(page: Page) {
  await page.addInitScript(() => {
    const cues: Cues = { strikes: 0, audio: [], gaps: [] }
    Object.assign(window, { cues })
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer) {
        const samples = this.buffer.getChannelData(0)
        const peak = samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0)
        cues.audio.push(Math.round(peak * 100))
      }
      return start.apply(this, args)
    }
    const animate = Element.prototype.animate
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args)
      if (this.matches('.gavel-swing')) cues.strikes++
      if (this.matches('.waiting-action .gavel-swing')) {
        const measure = () => {
          if (!this.isConnected) return
          const caption = document.querySelector('.table-caption')!.getBoundingClientRect()
          for (const card of document.querySelectorAll('.market .property-card')) {
            cues.gaps.push(card.getBoundingClientRect().top - caption.bottom)
          }
          if (animation.playState === 'running') requestAnimationFrame(measure)
        }
        requestAnimationFrame(measure)
      }
      return animation
    }
  })
}

function readCues(page: Page) {
  return page.evaluate(() => Reflect.get(window, 'cues') as Cues)
}

test('one impact per accepted bid, with independent sound and motion controls', async ({
  person,
}) => {
  const pages = await Promise.all([person(), person({ relay: true }), person({ screen: 'phone' })])
  for (const p of pages) {
    await p.emulateMedia({ reducedMotion: 'no-preference' })
    await observe(p)
  }
  await humanRoom(pages)
  await start(pages)
  const first = await currentPlayer(pages)
  await first.setViewportSize({ width: 320, height: 568 })
  const second = pages[(pages.indexOf(first) + 1) % pages.length]
  const third = pages[(pages.indexOf(first) + 2) % pages.length]
  await second.getByRole('button', { name: 'Vypnout zvuk' }).click()
  await third.emulateMedia({ reducedMotion: 'reduce' })
  const muted = await readCues(second)
  await fits(first)
  await expect(first.getByRole('heading', { name: 'Jsi na tahu', exact: true })).toBeVisible()
  await expect(first.getByTestId('bid')).toHaveAccessibleName('Přihodit')
  await expect(first.locator('.market > div').last()).toHaveCSS('opacity', '1')
  await move(pages, 'bid')
  for (const p of pages) await expect(p.locator('.seat-status > span')).toContainText([/1.*000/])
  await expect(first.locator('.your-turn')).toHaveCount(0)
  await expect(second.getByRole('heading', { name: 'Jsi na tahu', exact: true })).toBeVisible()
  await first.locator('.language').click()
  await expect(first.locator('.waiting-action')).toContainText('Your bid')
  // Only the gavel has a strong attack. The quieter turn cue must not count.
  const attacks = async (p: Page) => (await readCues(p)).audio.filter((peak) => peak > 50).length
  await first.locator('.waiting-action .gavel-swing').evaluate(async (head) => {
    await Promise.all(head.getAnimations().map((animation) => animation.finished))
  })
  expect((await readCues(first)).strikes).toBe(1)
  const { gaps } = await readCues(first)
  expect(gaps.length).toBeGreaterThan(0)
  expect(Math.min(...gaps)).toBeGreaterThan(0)
  expect(await attacks(first)).toBe(1)
  expect((await readCues(third)).strikes).toBe(0)
  expect(await attacks(third)).toBe(1)
  expect((await readCues(second)).audio).toEqual(muted.audio)
  const before = await readCues(second)
  await move(pages, 'bid')
  await expect(second.locator('.waiting-action')).toContainText('Tvoje nabídka')
  expect((await readCues(second)).strikes).toBe(before.strikes + 1)
  expect((await readCues(second)).audio).toEqual(muted.audio)
  await expect.poll(() => attacks(first)).toBe(2)
})

test('each home lands at its buyer, even when two are awarded together', async ({ person }) => {
  const host = await person({ screen: 'phone' })
  const guest = await person({ relay: true })
  const still = await person({ screen: 'compact' })
  const pages = [host, guest, still]
  for (const p of [host, guest]) {
    await p.emulateMedia({ reducedMotion: 'no-preference' })
    // Hold only the decorative copy. The next player must remain free to act.
    await p.addInitScript(() => {
      const animate = Element.prototype.animate
      Element.prototype.animate = function (...args) {
        const animation = animate.apply(this, args)
        if (this.matches('.in-flight')) animation.pause()
        return animation
      }
    })
  }
  await humanRoom(pages)
  await start(pages)
  const ranks = await host.locator('.market .property-rank').allTextContents()
  const winner = pages.indexOf(await currentPlayer(pages))
  const low = (winner + 1) % pages.length
  const next = (winner + 2) % pages.length
  await move(pages, 'bid')
  await move(pages, 'pass')
  await expect(host.locator('.in-flight')).toHaveCount(1)
  await expect(host.locator('.in-flight')).toHaveAttribute('data-to-seat', String(low))
  await expect(pages[next].getByTestId('pass')).toBeEnabled()
  await fits(host)
  await move(pages, 'pass')

  for (const p of [host, guest]) {
    const cards = p.locator('.in-flight')
    await expect(cards).toHaveCount(3)
    await expect(cards.locator('.property-rank')).toHaveText(ranks)
    await expect(p.locator('.winning-card')).toHaveAttribute('data-to-seat', String(winner))
    const paths = await cards.evaluateAll((elements) =>
      elements.map((card) => {
        const animation = card.getAnimations()[0]
        const { delay = 0, endTime } = animation.effect!.getComputedTiming()
        animation.currentTime = Number(endTime) - 0.1
        const seat = card.getAttribute('data-to-seat')
        const icon = document.querySelector(`.seat[data-seat="${seat}"] .seat-status svg`)!
        const a = card.getBoundingClientRect()
        const b = icon.getBoundingClientRect()
        const distance = Math.hypot(
          a.x + a.width / 2 - b.x - b.width / 2,
          a.y + a.height / 2 - b.y - b.height / 2,
        )
        return { seat: Number(seat), distance, delay }
      }),
    )
    expect(paths.map((path) => path.seat)).toEqual([low, next, winner])
    expect(paths.every((path) => path.distance < 2)).toBe(true)
    expect(paths[2].delay).toBeGreaterThan(paths[1].delay)
  }
  await expect(still.getByTestId('reveal')).toBeVisible()
  await expect(still.locator('.in-flight')).toHaveCount(0)
  await expect(still.locator('.seat[data-winner] .seat-status')).toHaveText(ranks[2])
  await expect(pages[winner].locator('.auction-result')).toContainText('je tvůj!')
  await expect(pages[low].locator('.auction-result')).toContainText(
    ['Kuba', 'Bára', 'Ondra'][winner],
  )
  await advance(host)
  for (const p of pages) await expect(p.locator('.in-flight, .seat[data-winner]')).toHaveCount(0)
})
