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

The [browser counters](../tests/e2e/network.ts) run on every player's page from room creation through final scores. They count UTF-8 bytes for text and raw bytes for binary messages. They exclude the rematch and web download.

- **control** includes room registration, membership events, WebRTC setup, route changes and room locks.
- **relay** counts game payloads on both sides of the server. An ordinary frame carries a one-byte guest address on the host's socket, or five bytes for IDs from 255 onwards. A group frame has a two-byte prefix. Its payload counts once on the way in and once per recipient on the way out.
- **direct** counts successful calls to `RTCDataChannel.send` once at the sender. A direct room must have zero relayed game bytes. A relay-only room must have zero direct bytes.
- **wsFramed** adds frame headers, extended lengths and client masking to WebSocket payloads. **rtcTransport** sums Chromium's `transport.bytesSent` from `getStats()` across peers. These counters already include the application data. Add the two transport counters together for a broader estimate.

### Local Chromium comparison

Production builds on loopback with external STUN disabled. The baseline at `16fea2a` instruments the original JSON protocol. The v4 build at `47ef7b6` uses the same actions. Each three-seat game plays ten auctions and ten sales, each six-seat game five of each. The first two bidders raise, remaining bidders pass, and sellers lock choices concurrently after the first seller changes their selection. The tests verify all browsers agree on the results.

Each cell shows the median of three runs per revision, in bytes. Totals were calculated for each run before taking medians. Deals, starting seats, timing and ICE candidates can change the numbers.

| Classic game        |             Game payload |        With room control |  With transport overhead |
| ------------------- | -----------------------: | -----------------------: | -----------------------: |
| Three seats, direct |   85,523 → 3,100 (27.6×) |   96,628 → 6,617 (14.6×) |  118,193 → 25,065 (4.7×) |
| Three seats, relay  |  229,413 → 5,970 (38.4×) |  231,064 → 6,913 (33.4×) |  233,810 → 8,275 (28.3×) |
| Six seats, relay    | 635,707 → 12,300 (51.7×) | 639,429 → 14,252 (44.9×) | 645,103 → 16,432 (39.3×) |

For the last column a local test server measured changes in `socket.bytesRead` and `socket.bytesWritten` after the WebSocket upgrade, adding Chromium's WebRTC transport counter. This includes any heartbeat during the run. The browser's `wsFramed` estimate excludes those ping/pong frames. The difference was 0 or 24 bytes in the nine v4 runs. The comparison excludes the HTTP upgrade, TCP/IP headers and any HTTPS proxy. These byte ratios do not measure latency.

To repeat the scenarios at each revision, run the following after installing dependencies. The current suite prints application and transport counters. The baseline prints application counters only.

```sh
npm run build
npx playwright test multiplayer --grep "classic · direct|classic · relay" --workers=1 --repeat-each=3
```

### Protocol and recovery

Protocol v4 uses binary game messages on both routes. The host compares each private view with the preceding view for the same seat. It sends changed sections, the exact remaining time, newly completed rounds and the sender's receipt. The host can group byte-identical messages for explicitly selected relay recipients. The server checks each recipient's rate limit and forwards the opaque payload. Only the separate random ticket can reclaim a seat.

Joining, changing routes or missing a revision triggers a full snapshot. If WebRTC closes during a move, the guest resends its unconfirmed command over the relay with the original ID and revision. The host recognizes a duplicate even if only the receipt was lost. Deploy the server and client together and refresh older tabs. IndexedDB saves retain version 1.

### Loading checks

In fresh Chromium profiles with Brotli and Czech text, the desktop menu (1366 × 768) went from 362,065 to 301,477 bytes and the phone menu (390 × 844) from 335,114 to 274,526 bytes. Opening the rules, then solo setup and the same first deal brought cumulative totals to 461,142 and 434,191 bytes respectively, down from 577,027 and 550,076. This compares the original build with the final client-side validation changes. Sum `encodedBodySize` across navigation and resource timing entries after fonts and images finish loading. With a fixed deal and reduced motion, all 24 screenshots matched pixel for pixel across Czech and English, both sizes and six views.

The [interface tests](../tests/e2e/interface.spec.ts) check the menu font budget, fallback faces and all 30 original illustrations. With a simulated HTTP `Age` of 172,800 seconds, reopening the gallery went from 30 conditional requests to zero. The old 304 responses already omitted the image bodies. Each versioned illustration uses its own content hash. To regenerate the checked-in font subsets after updating Fontsource, see [the font script](../scripts/subset-fonts.py).
