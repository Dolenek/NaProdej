# Testing NaProdej

[Český přehled](../README.cs.md) · [English overview](../README.md) · [Provoz na Linuxu](DEPLOY.md)

The local suite uses Node.js 22.20 or newer, npm and Playwright's Chromium. Run it from the project root.

```sh
npm ci
npx playwright install chromium
npm run verify
```

On Linux the browser also needs its system libraries. A machine provisioned for Playwright may already have them. See the [Playwright browser setup guide](https://playwright.dev/docs/browsers#install-system-dependencies).

## What the tests cover

| Suite                                                                                 | Coverage                                                                                                                                          |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Rules](../tests/engine.test.ts)                                                      | Starting cash, decks, refunds, all 720 possible sale confirmation orders at six seats, the last seller and tie-breaking                           |
| [Simulations](../tests/simulation.test.ts)                                            | 1,250 games per seat count and variant. Replays the ledger to check ownership, cash, checks and rank for every player                             |
| [Table](../tests/table.test.ts) · [Updates](../tests/updates.test.ts)                 | Seat ownership, stale actions, simultaneous choices, identical messages for others when a secret choice changes and recovery from missing updates |
| [Binary messages](../tests/codec.test.ts)                                             | Exact private views, deadlines, reconnect snapshots, scores and payload budgets across both modes and all table sizes                             |
| [Room service](../tests/rooms.test.ts)                                                | Ticket checks, room boundaries, capacity, transfer between tabs, host recovery, expiry and simultaneous updates to five guests                    |
| [Interface](../tests/e2e/interface.spec.ts)                                           | Portrait and landscape layouts, all 30 illustrations, language, sound, keyboard dismissal, solo play, reload and rematch                          |
| [Effects](../tests/feedback.test.ts) · [Browser checks](../tests/e2e/effects.spec.ts) | Confirmed bids, mute and reduced motion, synthetic audio at 44.1 and 48 kHz, card destinations and advancing while cards are in flight            |
| [Auctions](../tests/e2e/auction.spec.ts)                                              | Cash previews, odd and even refunds, a bid of $28,000 and starting the next round with no cash in both variants                                   |
| [Multiplayer](../tests/e2e/multiplayer.spec.ts)                                       | Six full matches in separate browser profiles, rotation during play, card and price visibility, direct, relayed and mixed rooms                   |
| [Recovery](../tests/e2e/resilience.spec.ts)                                           | Direct channel loss, guest and host restoration during auctions and sealed sales, invitations and permanent bot substitution                      |

`npm run verify` runs the full suite with one production build. For faster feedback, `npm test` runs only Vitest and `npm run check` adds type checking and the production build. The room tests open temporary loopback ports.

`npm run test:e2e` builds the project and runs just the browser suite. By default Playwright starts a fresh production server on `127.0.0.1:4183` with external STUN disabled. Each player gets a separate browser context, including its own IndexedDB database. When a browser test fails, Playwright saves a screenshot under `test-results/`.

To run just one scenario after a build, use a title filter.

```sh
npx playwright test multiplayer --grep '6 seats · classic'
```

To test an existing **local test deployment**, point Playwright at its root URL. The tests create and close real rooms. They never need an account or a public deployment.

```sh
E2E_BASE_URL=http://127.0.0.1:3000 npx playwright test
```

For manual testing, `npm run dev` starts Vite with the same room service. Use different browser profiles or devices. Reopening the same room in the same profile transfers the seat.

To check sound and motion by ear and eye, start a solo game with sound enabled. Raise the bid once. The gavel should hit the block as the knock sounds. Pass on a later turn and watch the lowest card move to your seat. When two players remain, the last pass should send one card to each seat. With reduced motion enabled, the trophy and the house numbers should still make the result clear.

## Reading the network measurements

The multiplayer suite observes WebSocket frames on every browser page. It counts UTF-8 bytes for text and raw bytes for binary messages received and sent at `/socket`. A forwarded message counts twice, once on the way into the server and once on the way out. The test also measures successful calls to `RTCDataChannel.send` in the browser. The report stores only byte totals.

- **control** includes room registration, membership events, WebRTC setup, route changes and room locks.
- **relay** includes binary game messages forwarded over WebSocket, including the four-byte address on the host's connection. A direct room must report zero relayed bytes.
- **direct** counts game messages sent over WebRTC once, at the sender. A relay-only room must report zero direct bytes.

The two three-player scenarios follow the same sequence of actions. Each plays ten classic auctions and ten selling rounds. The opening player raises the initial bid to two bills, another player bids three, and every remaining auction action is a pass. The first seller changes their selection before confirming, then the remaining sellers confirm concurrently. The test compares final standings across browsers before starting a rematch.

The counters exclude static assets, protocol headers, transport keepalives and the rematch. These are application payloads. CPU use, real-world latency and the percentage of networks permitting direct connections require separate measurements.

### Local Chromium comparison

These production builds used the same Playwright scenarios on loopback with external STUN disabled. The baseline at `16fea2a` adds measurement to the original JSON protocol. The binary build at `c8d112b` uses the same actions, with a fresh deal each time. The factors divide the original byte count by the new count.

| Classic game        | Game bytes before → after | Game reduction | Control bytes before → after | Reduction including control |
| ------------------- | ------------------------: | -------------: | ---------------------------: | --------------------------: |
| Three seats, direct |            85,421 → 7,261 |          11.8× |              11,103 → 10,547 |                        5.4× |
| Three seats, relay  |          229,343 → 15,314 |          15.0× |                1,651 → 1,371 |                       13.8× |
| Six seats, relay    |          634,855 → 40,040 |          15.9× |                3,722 → 3,022 |                       14.8× |

Run the comparison at each revision with `npm run build` followed by the command below. The starting seat, number of guest commands and ICE candidates can change the totals slightly.

```sh
npx playwright test multiplayer --grep "classic · direct|classic · relay" --workers=1
```

Protocol v2 uses binary messages on both routes. During a turn the host still sends the complete private game view except for previous rounds. A new connection, a route change or a missing revision triggers a full snapshot. The server forwards opaque binary data and assigns each guest a room-local address. Authentication still uses the separate random ticket. Deploy the server and client together. A browser tab running the previous protocol needs a refresh. IndexedDB saves retain their own version.
