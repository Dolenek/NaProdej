# Testing NaProdej

[Český přehled](../README.md) · [English overview](../README.en.md) · [Provoz na Linuxu](DEPLOY.md)

The local suite uses Node.js 22.20 or newer, npm and Playwright's Chromium. Run it from the project root.

```sh
npm ci
npx playwright install chromium
npm run check
npm run test:e2e
```

On Linux the browser also needs its system libraries. A machine provisioned for Playwright may already have them. See the [Playwright browser setup guide](https://playwright.dev/docs/browsers#install-system-dependencies).

## What the tests cover

| Suite                                                                 | Coverage                                                                                                                           |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| [Rules](../tests/engine.test.ts)                                      | Starting cash, deck sizes, the printed auction example, refunds, invalid actions, hidden choices, the last seller and tie-breaking |
| [Simulations](../tests/simulation.test.ts)                            | 1,250 seeded games per combination of 3–6 seats and two variants, including checks for card and money conservation                 |
| [Table](../tests/table.test.ts) · [Updates](../tests/updates.test.ts) | Seat ownership, stale messages, simultaneous choices, private views and recovery from missing updates                              |
| [Room service](../tests/rooms.test.ts)                                | Ticket checks, room boundaries, capacity, host recovery, expiry and updates sent to all five guests at once                        |
| [Interface](../tests/e2e/interface.spec.ts)                           | Mobile layouts, all 30 illustrations, language, sound, keyboard dismissal, solo play, reload and rematch                           |
| [Multiplayer](../tests/e2e/multiplayer.spec.ts)                       | Six complete multiplayer scenarios with separate browser profiles, direct links, relayed links and mixed rooms                     |
| [Recovery](../tests/e2e/resilience.spec.ts)                           | Direct channel loss, guest and host restoration, room codes, in-page invitations and permanent bot substitution                    |

`npm run check` runs Vitest, type checks the project and builds both the client and the production server. The room tests open temporary loopback ports. `npm run test:e2e` builds the project and starts a fresh server on `127.0.0.1:4183` with external STUN disabled. Each player gets a separate browser context, including its own IndexedDB database.

To run just one scenario after a build, use a title filter.

```sh
npx playwright test multiplayer --grep '6 seats · classic'
```

To test an existing **local test deployment**, point Playwright at its root URL. The tests create and close real rooms. They never need an account or a public deployment.

```sh
E2E_BASE_URL=http://127.0.0.1:3000 npx playwright test
```

For manual testing, `npm run dev` starts Vite with the same room service. Use different browser profiles or devices. Reopening the same room in the same profile transfers the seat.

## Reading the network measurements

The multiplayer suite observes WebSocket frames on every browser page. It counts UTF-8 bytes for each text message received and sent at `/socket`. A message forwarded by the server therefore counts both the incoming and outgoing copy. The test stores only byte totals in its report.

- **control** includes room registration, membership events, WebRTC setup, route changes and room locks.
- **relay** includes game messages forwarded over WebSocket. A direct room must report zero relayed bytes.

The two three-player scenarios follow the same sequence of actions. Each plays ten classic auctions and ten selling rounds. The opening player raises the initial bid to two bills, another player bids three, and every remaining auction action is a pass. The first seller changes their selection before confirming, then the remaining sellers confirm concurrently. The test compares final standings across browsers before starting a rematch.

The counters exclude static assets, raw WebRTC traffic, protocol headers, transport keepalives and the rematch. The comparison measures application traffic through the room service. CPU use, real-world latency and the percentage of networks permitting direct connections require separate measurements.
