<p align="center">
  <a href="README.cs.md">Česky</a>　·　<strong>English</strong>
</p>

<h1 align="center">NaProdej</h1>
<p align="center"><strong>3–6 players　·　20 minutes　·　English and Czech　·　No accounts</strong></p>

![Three tickets against a riverside skyline let you create a room, join a game or play with bots.](docs/media/welcome-en.webp)

One player opens a private room and shares a link or a six-digit code. Their browser deals the cards, runs the auction and keeps score. Invite friends, fill empty seats with bots or choose **Play with bots** for a solo game.

## Would you pay $6,000 for the château?

Your <span>$</span>2,000 is already on the table. Klára just bid <span>$</span>5,000. Pass now and you get the wagon plus <span>$</span>1,000 back. Put in another <span>$</span>4,000 and you take the lead. How much will the château fetch when it’s time to sell?

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/table-en.webp">
  <img src="docs/media/match-en.webp" alt="Kuba bids $6,000. The gavel strikes. After the last pass, the château, number 27, flies to his seat. He later sells it for a $14,000 check.">
</picture>

_Highlights from a four-player game. [Still image of the auction](docs/media/table-en.webp) · [Watch the sequence](docs/media/match-en.webp)_

## The same game from Bára’s phone

<p align="center">
  <img width="31%" src="docs/media/bid-en.webp" alt="Bára can raise to $3,000 or take the wagon for free.">
  <img width="31%" src="docs/media/pick-en.webp" alt="Bára picks the theatre, number 25. One of the four checks is void.">
  <img width="31%" src="docs/media/reveal-en.webp" alt="The simultaneous reveal gives Bára the second-highest check, worth $10,000.">
</p>

**Buy.** Before you bid, the table shows how much you’ll add, how much you’ll have left and what you’ll get if you pass. The gavel strikes when a bid is accepted. Pass and the lowest remaining property flies to your seat. The last bidder takes the highest one.

**Sell.** Choose a card in secret. Once everyone locks in, the cards flip together. Bára’s theatre at 25 beats the spa and the town hall. The château at 27 takes the biggest check.

**Score.** Add your checks and unspent bills. The player with more unspent cash wins a tie. If that still leaves a tie, the players share the win.

In **One short**, each auction offers one fewer property than there are players. The first player to pass gets their full bid back and walks away empty-handed. If just one seller remains, they collect all outstanding checks automatically.

Browse all **30 original illustrations** in the in-game rulebook. Czech travel posters inspired the artwork. At the smallest card sizes the rank takes priority, so you can still compare a full hand on a phone.

Use the speaker in the toolbar to mute the game. Your browser remembers the setting. With reduced motion enabled on your device, cards go straight to their owners. A gold trophy marks the auction winner.

## Who runs the table?

```mermaid
flowchart TB
    S["Linux · Node.js<br/>web, rooms and signaling"]
    H["Host browser<br/>rules, decks and bots"]
    P["Guest browser<br/>private hand and shared table"]
    S <-->|WebSocket| H
    S <-->|WebSocket| P
    H <==>|WebRTC · moves and results| P
    classDef host fill:#ffc542,stroke:#102f42,color:#102f42
    classDef guest fill:#fff6de,stroke:#102f42,color:#102f42
    classDef server fill:#164760,stroke:#102f42,color:#fff6de
    class H host
    class P guest
    class S server
```

Each guest negotiates an independent connection to the host. If a pair cannot open a direct channel or loses it mid-game, their messages switch to WebSocket relay. Other pairs stay connected directly. The [game engine](src/game/engine.ts) builds a private view for each seat. [Bots](src/game/bot.ts) make decisions using the same information a player would see.

| Three-player game on localhost | Room management | Game data over WebRTC | Game data relayed by server |
| ------------------------------ | --------------: | --------------------: | --------------------------: |
| Direct WebRTC                  |        ≈ 3.5 kB |              ≈ 3.1 kB |                     **0 B** |
| Both guests on WebSocket relay |        ≈ 0.9 kB |                   0 B |                    ≈ 6.0 kB |

The [browser test](tests/e2e/multiplayer.spec.ts) measures messages from room creation through final scores. It counts direct messages once at the sender and WebSocket messages on both sides of the server. The table shows medians from three local games per route, excluding the web download and transport overhead. The [detailed measurements](docs/TESTING.md#reading-the-network-measurements) also cover transport overhead, six seats and the original JSON protocol.

**Play with people you trust.** The host has the entire game state. If they disconnect, the table waits five minutes for them to return in the same browser profile. Players can rejoin from the menu, the original link or the room code. After a minute away, an absent guest can be replaced by a bot for the rest of the match. Restarting the server closes online rooms.

## Under the hood

- **React, TypeScript and Vite** for the interface, Motion and Web Animations for [card movement](src/ui/cardFlights.ts), Web Audio for [sounds generated in the browser](src/ui/samples.ts).
- **WebRTC, WebSocket and IndexedDB** for direct play, relay and session recovery.
- **Vitest and Playwright** cover [10,000 simulated games](tests/simulation.test.ts), [simultaneous sales](tests/table.test.ts), [connection recovery](tests/e2e/resilience.spec.ts) and full matches with three to six browser profiles.

[Running the tests](docs/TESTING.md) · [Docker Compose and HTTPS (Czech)](docs/DEPLOY.md)

---

An unofficial web adaptation of _For Sale_ by Stefan Dorra, based on the [2023 Czech rulebook by TLAMA games / IELLO](https://www.tlamagames.com/user/documents/upload/pravidla/For-Sale_Rulebook_web.pdf). Illustrations, card graphics and sounds were created for this project.
