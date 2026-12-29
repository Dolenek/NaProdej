<p align="center">
  <strong>Česky</strong>　·　<a href="README.md">English</a>
</p>

<h1 align="center">NaProdej</h1>
<p align="center"><strong>3–6 hráčů　·　20 minut　·　Česky i anglicky　·　Bez účtu</strong></p>

![Hlavní menu s výhledem přes řeku a třemi lístky pro vytvoření místnosti, připojení ke hře a partii proti počítači.](docs/media/welcome-cs.webp)

Jeden z vás otevře místnost a pošle ostatním odkaz nebo šestimístný kód. Jeho prohlížeč pak řídí dražbu, rozdává karty a počítá výsledky. Prázdná místa můžou obsadit boti. Pro sólo partii stačí vybrat **Hrát proti počítači**.

## Dal bys za zámek šest tisíc?

Na stole máš 2 000 <span>$</span>. Klára právě nabídla 5 000 <span>$</span>. Když odstoupíš, získáš maringotku a tisícovka se ti vrátí. Přidej další 4 000 <span>$</span> a vedeš. Teď už jen odhadnout, za kolik pak zámek prodáš.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/media/table-cs.webp">
  <img src="docs/media/match-cs.webp" alt="Kuba přihodí na 6 000 $. Kladívko udeří a po posledním odstoupení k němu přiletí zámek číslo 27. Při prodeji za něj získá šek na 14 000 $.">
</picture>

_Zkrácená ukázka z partie čtyř hráčů. [Dražba bez animace](docs/media/table-cs.webp) · [Přehrát ukázku](docs/media/match-cs.webp)_

## Stejná partie očima Báry

<p align="center">
  <img width="31%" src="docs/media/bid-cs.webp" alt="Bára může přihodit na 3 000 $ nebo zdarma získat maringotku.">
  <img width="31%" src="docs/media/pick-cs.webp" alt="Bára vybírá z ruky divadlo číslo 25. Na stole je také neplatný šek.">
  <img width="31%" src="docs/media/reveal-cs.webp" alt="Po společném odhalení připadne Báře druhý nejvyšší šek na 10 000 $.">
</p>

**Dražba.** Před příhozem vidíš, kolik doplatíš, kolik ti zbude a co dostaneš při odstoupení. Přijatou nabídku potvrdí úder kladívka. Když odstoupíš, ke tvému jménu přiletí nejnižší zbývající dům. Poslední hráč získá ten nejvyšší.

**Prodej.** Vyber dům a potvrď ho. Ostatní uvidí tvoji volbu, až vyberou všichni. Bářino divadlo s číslem 25 překonalo lázně i radnici. Největší šek ale patří zámku s číslem 27.

**Výsledek.** Vyhrává hráč s nejvyšším součtem šeků a nevyužitých bankovek. Při shodě rozhodne zbývající hotovost. Pokud se shoduje i ta, vítězství se dělí.

Vedle klasiky je tu varianta **Někdo z nás ostrouhá!** V každé dražbě chybí jeden dům. První hráč, který odstoupí, dostane zpět celou nabídku a odejde bez domu. Když na konci zůstane jediný prodávající, automaticky získá zbývající šeky.

Všech **30 původních ilustrací** najdeš v pravidlech přímo ve hře. Vycházejí z českých cestovních plakátů. Na malých kartách má přednost velké číslo, podle kterého se přidělují šeky.

Zvuk vypneš ikonou reproduktoru v horní liště. Hra si volbu zapamatuje. Pokud máš v systému zapnuté omezení pohybu, karty se připíšou rovnou. Vítěze dražby poznáš podle zlatého poháru.

## Jak funguje hostování

```mermaid
flowchart TB
    S["Linux · Node.js<br/>web, místnosti a signalizace"]
    H["Prohlížeč hostitele<br/>pravidla, balíčky a boti"]
    P["Prohlížeč hráče<br/>vlastní ruka a veřejný stůl"]
    S <-->|WebSocket| H
    S <-->|WebSocket| P
    H <==>|WebRTC · tahy a výsledky| P
    classDef host fill:#ffc542,stroke:#102f42,color:#102f42
    classDef guest fill:#fff6de,stroke:#102f42,color:#102f42
    classDef server fill:#164760,stroke:#102f42,color:#fff6de
    class H host
    class P guest
    class S server
```

Každý hráč se připojuje k hostiteli zvlášť. Pokud se dvěma prohlížečům nepodaří otevřít přímý kanál nebo o něj přijdou, jejich zprávy převezme WebSocket. Ostatní pokračují přímo. [Herní logika](src/game/engine.ts) sestavuje pro každého hráče jeho vlastní pohled. [Boti](src/game/bot.ts) se rozhodují podle stejných informací.

| Lokální partie ve třech  | Řízení místnosti | Hra přes WebRTC | Hra přeposlaná serverem |
| ------------------------ | ---------------: | --------------: | ----------------------: |
| Přímé WebRTC             |         ≈ 3,5 kB |        ≈ 3,1 kB |                 **0 B** |
| Oba hosté přes WebSocket |         ≈ 0,9 kB |             0 B |                ≈ 6,0 kB |

[Prohlížečový test](tests/e2e/multiplayer.spec.ts) měří zprávy od založení místnosti po výsledky. Přímé zprávy započítá jednou u odesílatele. U WebSocketu počítá příchozí i odchozí data serveru. Tabulka uvádí mediány tří lokálních partií pro každý způsob spojení, bez stažení webu a režie přenosu. [Podrobné měření](docs/TESTING.md#reading-the-network-measurements) zahrnuje i režii, výsledky pro šest míst a porovnání s původním protokolem JSON.

**Hraj s lidmi, kterým věříš.** Hostitel má u sebe celý stav partie. Na návrat po výpadku má pět minut ve stejném profilu prohlížeče. Hru lze obnovit z menu, původního odkazu i zadáním kódu. Za jiného odpojeného hráče může po minutě převzít místo bot. Restart serveru uzavře online místnosti.

## Pod kapotou

- **React, TypeScript a Vite** pro rozhraní, Motion a Web Animations pro [pohyb karet](src/ui/cardFlights.ts), Web Audio pro [zvuky vytvářené v prohlížeči](src/ui/samples.ts).
- **WebRTC, WebSocket a IndexedDB** pro spojení, záložní přenos a návrat ke stolu.
- **Vitest a Playwright** pro [10 000 simulovaných partií](tests/simulation.test.ts), [současné prodeje](tests/table.test.ts), [obnovu připojení](tests/e2e/resilience.spec.ts) a celé hry ve třech až šesti prohlížečích.

[Jak hru otestovat](docs/TESTING.md) · [Docker Compose a HTTPS](docs/DEPLOY.md)

---

Neoficiální webové zpracování hry _Na prodej_ od Stefana Dorry podle [českých pravidel TLAMA games / IELLO, vydání 2023](https://www.tlamagames.com/user/documents/upload/pravidla/For-Sale_Rulebook_web.pdf). Ilustrace, grafika karet a zvuky vznikly pro tento projekt.
