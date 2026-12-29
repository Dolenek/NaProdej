import { estateImages } from '../../server/art'
import { create, expect, fits, leave, test } from './people'

test('menu preloads just the visible background and three small card illustrations', async ({
  person,
}) => {
  for (const screen of ['desktop', 'phone'] as const) {
    const page = await person({ screen })
    await page.goto('/', { waitUntil: 'networkidle' })
    await expect(page.locator('.fan img')).toHaveCount(3)
    const images = await page.evaluate(async () => {
      await document.fonts.ready
      const cards = [...document.querySelectorAll<HTMLImageElement>('.fan img')]
      await Promise.all(cards.map((card) => card.decode()))
      const background = getComputedStyle(
        document.querySelector('.town')!,
        '::before',
      ).backgroundImage
      return {
        fontBytes: (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
          .filter((r) => /\.woff2?$/.test(r.name))
          .reduce((sum, r) => sum + r.encodedBodySize, 0),
        urls: performance
          .getEntriesByType('resource')
          .filter((r) => /\.(webp|avif)$/.test(r.name))
          .map((r) => r.name),
        preloads: [...document.querySelectorAll<HTMLLinkElement>('link[as="image"]')]
          .filter((link) => !link.media || matchMedia(link.media).matches)
          .map((link) => link.href),
        widths: cards.map((card) => card.naturalWidth),
        background,
      }
    })
    expect(images.urls).toHaveLength(4)
    expect(images.fontBytes).toBeGreaterThan(0)
    expect(images.fontBytes).toBeLessThan(72_000)
    expect(images.urls.sort()).toEqual(images.preloads.sort())
    expect(images.widths).toEqual([288, 288, 288])
    expect(images.background.includes('town-portrait')).toBe(screen === 'phone')
  }
})

test('less common nickname characters can still load the original faces', async ({ person }) => {
  const page = await person()
  await page.goto('/')
  await page.getByTestId('solo-menu').click()
  await page.locator('#nickname').fill('Jiří')
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready
    const used = new Set([...document.fonts].filter((face) => face.status === 'loaded'))
    const body = '600 18px "IBM Plex Sans Variable"'
    const heading = '600 26px "Bitter Variable"'
    return Promise.all(
      [body, heading].map(async (font) => {
        const extra = await document.fonts.load(font, 'Ŵ')
        return extra.some((face) => face.status === 'loaded' && !used.has(face))
      }),
    )
  })
  expect(loaded).toEqual([true, true])
})

test('a saved solo game fits on a small ticket and opens the same table', async ({ person }) => {
  const p = await person({ screen: 'compact' })
  await p.goto('/')
  await p.getByTestId('solo-menu').click()
  await p.getByTestId('solo').click()
  await p.getByTestId('auction').waitFor()
  const ranks = await p.locator('.market .property-rank').allTextContents()
  await p.goto('/')
  await expect(p.getByTestId('resume')).toBeVisible()
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 568, height: 320 },
  ]) {
    await p.setViewportSize(viewport)
    await fits(p)
    const lines = await p
      .locator('.ticket-wording')
      .evaluateAll((labels) =>
        labels.map((label) =>
          Math.round(label.clientHeight / parseFloat(getComputedStyle(label).lineHeight)),
        ),
      )
    expect(lines).toEqual([1, 1, 1, 1])
    await p.locator('.language').click()
  }
  await p.getByTestId('resume').click()
  await expect(p.locator('.market .property-rank')).toHaveText(ranks)
  await expect(p).toHaveURL(/#solo$/)
})

test('a full lobby keeps the host controls on screen on small phones', async ({ person }) => {
  const host = await person({ screen: 'compact' })
  await create(host)
  for (let i = 0; i < 5; i++) await host.getByTestId('add-bot').click()
  await expect(host.getByTestId('start')).toBeEnabled()
  for (const viewport of [
    { width: 360, height: 640 },
    { width: 390, height: 844 },
    { width: 320, height: 568 },
    { width: 568, height: 320 },
    { width: 640, height: 360 },
    { width: 844, height: 390 },
  ]) {
    await host.setViewportSize(viewport)
    await fits(host)
    await host.locator('.language').click()
    await fits(host)
  }
})

test('phone landscape keeps the menu, keyboard focus and setup controls in view', async ({
  person,
}) => {
  const p = await person()
  await p.setViewportSize({ width: 568, height: 320 })
  await p.goto('/')
  await fits(p)
  await p.getByTestId('create').focus()
  await p.keyboard.press('Tab')
  const join = p.getByTestId('join-menu')
  await expect(join).toBeFocused()
  const focus = await join.evaluate((el) => {
    const style = getComputedStyle(el)
    const ring = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset)
    const { top, bottom } = el.getBoundingClientRect()
    const prev = el.previousElementSibling!.getBoundingClientRect()
    const next = el.nextElementSibling!.getBoundingClientRect()
    return { ring, gap: Math.min(top - prev.bottom, next.top - bottom) }
  })
  expect(focus.ring).toBeGreaterThan(0)
  expect(focus.ring).toBeLessThan(focus.gap)
  await p.keyboard.press('Enter')
  await expect(p.locator('#code')).toBeFocused()
  await fits(p)
  await p.getByRole('button', { name: 'Zpět', exact: true }).click()
  await p.getByTestId('solo-menu').click()
  await p.locator('.variant button').last().click()
  await fits(p)
  await p.locator('.language').click()
  await fits(p)
  await p.getByRole('button', { name: 'Back', exact: true }).click()
  await p.getByTestId('create').click()
  await expect(p.getByTestId('start')).toBeDisabled()
  await fits(p)
})

test('all estates, language, rules, avatar picker and local preferences', async ({ person }) => {
  const p = await person({ screen: 'compact' })
  await p.goto('/')
  await fits(p)
  const toEnglish = p.getByRole('button', { name: 'Switch to English' })
  await expect(toEnglish).toHaveText('English')
  await expect(toEnglish).toHaveAttribute('lang', 'en')
  await toEnglish.click()
  await expect(p.locator('html')).toHaveAttribute('lang', 'en')
  const toCzech = p.getByRole('button', { name: 'Přepnout do češtiny' })
  await expect(toCzech).toHaveText('Česky')
  await expect(toCzech).toHaveAttribute('lang', 'cs')
  await p.getByRole('button', { name: 'Mute' }).click()
  await p.getByRole('button', { name: 'How to play' }).click()
  const rules = p.getByRole('dialog')
  await expect(rules).toContainText('One short')
  const book = rules.locator('article')
  const cards = book.locator('[data-home] img')
  await expect(cards).toHaveCount(0)
  const cached: string[] = []
  p.on('response', (response) => {
    const url = new URL(response.url())
    if (
      url.pathname.startsWith('/art/') &&
      response.headers()['cache-control']?.includes('immutable')
    )
      cached.push(url.pathname + url.search)
  })
  await book.locator('summary').click()
  await expect(cards).toHaveCount(30)
  const sizes = await cards.evaluateAll(async (images) =>
    Promise.all(
      images.map(async (el) => {
        const img = el as HTMLImageElement
        await img.decode()
        return [img.naturalWidth, img.naturalHeight]
      }),
    ),
  )
  expect(sizes.every(([w, h]) => w === 480 && h === 480)).toBe(true)
  expect(cached.sort()).toEqual(estateImages('public').sort())
  expect(
    await book.evaluate(
      (el) => el.scrollHeight > el.clientHeight && el.scrollWidth === el.clientWidth,
    ),
  ).toBe(true)
  await p.keyboard.press('Escape')
  await expect(rules).toHaveCount(0)
  await p.getByRole('button', { name: 'Change avatar' }).click()
  await p.getByRole('button', { name: 'Avatar 4' }).click()
  await p.getByRole('button', { name: 'Random nickname' }).click()
  expect(await p.locator('#nickname').inputValue()).toBeTruthy()
  await p.locator('#nickname').fill('Nela')
  await p.getByTestId('join-menu').click()
  await p.locator('#code').fill('1 x 2')
  await expect(p.locator('#code')).toHaveValue('12')
  await expect(p.getByTestId('join')).toBeDisabled()
  await p.getByRole('button', { name: 'Back', exact: true }).click()
  await p.getByTestId('solo-menu').click()
  await p.getByRole('button', { name: '6', exact: true }).click()
  await p.locator('.variant button').last().click()
  await fits(p)
  await p.getByTestId('solo').click()
  await expect(p.locator('.seat')).toHaveCount(6)
  await leave(p)
  await p.reload()
  await expect(p.getByRole('button', { name: 'Unmute' })).toBeVisible()
  await expect(p.locator('#nickname')).toHaveValue('Nela')
  await expect(p.locator('html')).toHaveAttribute('lang', 'en')
  expect(await p.evaluate(() => localStorage.getItem('naprodej.avatar'))).toBe('3')
})

test('solo play stays local, survives reload and finishes against bots', async ({ person }) => {
  const p = await person({ screen: 'phone' })
  let sockets = 0
  p.on('websocket', () => sockets++)
  // Speed up the bots' thinking time, leaving the game and UI unmodified.
  await p.addInitScript(() => {
    const schedule = window.setTimeout.bind(window)
    Object.defineProperty(window, 'setTimeout', {
      value: (fn: TimerHandler, ms?: number, ...args: unknown[]) =>
        schedule(fn, ms === 750 || ms === 450 ? 80 : ms, ...args),
    })
  })
  await p.goto('/')
  await p.locator('#nickname').fill('Martin')
  await p.getByTestId('solo-menu').click()
  await p.getByTestId('solo').click()
  await expect(p.getByTestId('board')).toHaveAttribute('data-phase', 'buy')
  await p.getByTestId('auction').waitFor()
  await p.getByTestId('wallet').click()
  await expect(p.getByRole('dialog')).toContainText('Volné peníze')
  await p.keyboard.press('Escape')
  const ranks = await p.locator('.market .property-rank').allTextContents()
  await p.reload()
  await expect(p.locator('.market .property-rank')).toHaveText(ranks)
  await expect(p.getByTestId('auction')).toBeVisible()
  for (let i = 0; i < 80; i++) {
    const step = p
      .locator(
        '[data-testid=pass], [data-testid=advance], [data-testid=hand-card]:enabled, [data-testid=results]',
      )
      .first()
    await step.waitFor()
    const next = await step.getAttribute('data-testid')
    if (next === 'results') break
    if (next === 'hand-card') {
      await step.click()
      await p.getByTestId('sell').click()
    } else await step.click()
  }
  await expect(p.getByTestId('score')).toHaveCount(3)
  await p.locator('.result-history').click()
  await expect(p.locator('.history-list section')).toHaveCount(20)
  await p.keyboard.press('Escape')
  await p.getByTestId('rematch').click()
  await expect(p.getByTestId('board')).toHaveAttribute('data-phase', 'buy')
  await leave(p)
  expect(sockets).toBe(0)
})
