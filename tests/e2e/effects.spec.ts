import type { Page } from '@playwright/test'
import { currentPlayer, expect, humanRoom, move, start, test } from './people'

interface Cues {
  strikes: number
  audio: number[]
}

// Observe the real Web Audio and Web Animations calls, without a test-only
// mode in the client or a race against a half-second animation.
async function observe(page: Page) {
  await page.addInitScript(() => {
    const cues: Cues = { strikes: 0, audio: [] }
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
      if (this.matches('.gavel-swing')) cues.strikes++
      return animate.apply(this, args)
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
  const second = pages[(pages.indexOf(first) + 1) % pages.length]
  const third = pages[(pages.indexOf(first) + 2) % pages.length]
  await second.getByRole('button', { name: 'Vypnout zvuk' }).click()
  await third.emulateMedia({ reducedMotion: 'reduce' })
  const muted = await readCues(second)
  await move(pages, 'bid')
  for (const p of pages) await expect(p.locator('.seat-status > span')).toContainText([/1.*000/])
  await first.locator('.language').click()
  await expect(first.locator('.waiting-action')).toContainText('Your bid')
  // Only the gavel has a strong attack. The quieter turn cue must not count.
  const attacks = async (p: Page) => (await readCues(p)).audio.filter((peak) => peak > 50).length
  expect((await readCues(first)).strikes).toBe(1)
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
