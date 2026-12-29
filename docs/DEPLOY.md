# Nasazení na Linux

[← NaProdej](../README.cs.md) · [English overview](../README.md)

Jeden kontejner obslouží stránku, pozvánky, připojování hráčů a případné předávání zpráv. Partie běží přímo v prohlížeči hostitele. Nepotřebuješ databázi, účet ani samostatný herní server.

## 1. Spusť aplikaci

V kořeni projektu na počítači s Docker Enginem a pluginem Docker Compose spusť následující příkazy. [Volba `--wait`](https://docs.docker.com/reference/cli/docker/compose/up/) počká na kontrolu stavu.

```sh
docker compose up --build --wait
docker compose ps
curl -fsS http://127.0.0.1:3000/healthz
```

Očekávaná odpověď je `ok`. Z téhož počítače nyní můžeš otevřít [lokální stůl](http://127.0.0.1:3000). Ve výchozím nastavení poslouchá publikovaný port pouze na lokální smyčce. Kontejner používá neprivilegovaného uživatele a souborový systém jen pro čtení.

Soubor `.env` je volitelný. Příklad je v [`.env.example`](../.env.example). Po změně hodnot spusť znovu `docker compose up --wait`.

| Proměnná    | Výchozí hodnota                | K čemu slouží                                                                        |
| ----------- | ------------------------------ | ------------------------------------------------------------------------------------ |
| `GAME_PORT` | `3000`                         | Port publikovaný na počítači. Uvnitř kontejneru zůstává port 3000.                   |
| `BIND_IP`   | `127.0.0.1`                    | IP adresa počítače pro publikovaný port.                                             |
| `STUN_URLS` | `stun:stun.l.google.com:19302` | Jedna či více adres STUN oddělených čárkou. Prázdné `STUN_URLS=` vypne externí STUN. |

## 2. Zpřístupni hru přes HTTPS

Příklad počítá s [Caddy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy) spuštěným přímo na stejném Linuxu. Zvol vlastní doménu nebo subdoménu a nasměruj na server její DNS. Pro standardní [automatické HTTPS](https://caddyserver.com/docs/automatic-https) musí být z internetu dostupné porty 80 a 443. Za domácím routerem zkontroluj také přesměrování těchto portů a dostupnost veřejné IP adresy.

Do stávajícího Caddyfile přidej blok se svou skutečnou doménou. Při změně `GAME_PORT` uprav i cílový port.

```caddyfile
hra.example.cz {
    reverse_proxy 127.0.0.1:3000
}
```

U instalace spravované službou systemd ověř konfiguraci před načtením.

```sh
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
curl -fsS https://hra.example.cz/healthz
```

Aplikace očekává kořen vlastní domény, protože používá cesty `/art/`, `/assets/` a `/socket`. Pokud už používáš jinou proxy, předej původní hlavičku `Host` včetně případného nestandardního portu, hlavičku `Origin` a povol WebSocket upgrade na `/socket`. Stránka i WebSocket patří na stejnou doménu. Prohlížeč přes HTTPS automaticky volí `wss://`. Port 3000 může zůstat lokální.

## 3. Zkus partii

1. Na veřejné adrese vytvoř místnost a zkopíruj pozvánku.
2. Otevři odkaz na telefonu nebo v jiném profilu prohlížeče. Dvě běžná okna téhož profilu sdílejí uložené místo.
3. Přidej třetího hráče nebo bota. V seznamu hráčů uvidíš způsob spojení s hostitelem.
4. Spusť hru a obnov stránku hostitele. Ostatní uvidí pauzu, poté se zobrazí stejný stůl.

### Co se přenáší

Po načtení webu udržuje každý člověk se serverem jeden WebSocket pro správu místnosti, přítomnost a vyjednání spojení. Prohlížeč hostitele zpracovává nabídky, skryté volby, výplaty i tahy botů. Ostatním posílá pouze jejich vlastní pohled na stůl.

- **Přímo** znamená WebRTC datový kanál mezi hráčem a hostitelem. [STUN pomáhá prohlížečům najít cestu](https://webrtc.org/getting-started/peer-connections) mezi sítěmi. Při výchozím nastavení prohlížeče kontaktují službu Googlu. Je možné použít vlastní STUN nebo jej vypnout. Přímé spojení může účastníkům odhalit síťové adresy.
- **Přes server** znamená, že pro danou dvojici nešlo přímý kanál vytvořit nebo se přerušil. Po nejvýše 5,5 s vyjednávání se pro její herní zprávy použije WebSocket. Ostatní přímá spojení zůstávají zachována. Na serveru tak projde i obsah zpráv daného hráče. Server si neukládá průběh partie.
- **Sólo** po načtení aplikace neotevírá herní WebSocket. Obrázky se mohou dál načítat z webu podle potřeby.

### Přerušení a návrat

- Hostitel musí mít během hry otevřenou kartu. Po výpadku má **5 minut** na návrat ve stejném profilu a na stejné doméně. Otevře předchozí odkaz nebo použije návrat v menu. Při výslovném ukončení místnosti končí hra ihned pro všechny.
- Když vypadne jiný hráč, hra se pozastaví. Po **60 sekundách** může hostitel předat jeho místo botovi do konce partie. Původní místo poté nejde převzít zpět.
- Prohlížeč ukládá do IndexedDB návratový klíč. U hostitele ukládá i aktuální stůl. Vymazáním dat webu nebo zavřením posledního anonymního okna může tato možnost zaniknout. Pozvánka obsahuje pouze šestimístný kód.
- Hostitel má ve svém zařízení kompletní stav včetně skrytých karet. Hraj s lidmi, kterým věříš. Kód místnosti sdílej jen s účastníky.

### Provoz a aktualizace

Registr místností je v paměti jedné instance Node.js. **Restart kontejneru ukončí existující místnosti.** Aktualizuj mezi partiemi. Spouštěj jednu repliku. Při připojení přes jedinou reverzní proxy se limit 180 nových spojení za minutu vztahuje společně na její IP adresu.

Protokol v4 vyžaduje společnou aktualizaci webu a serveru. Starší záložka při připojení vyzve hráče k obnovení stránky. Uložené sólové partie v IndexedDB zůstávají čitelné. Pokud používáš vlastní mezipaměť před serverem, zachovej parametr `?v=` v klíči pro `/art/`. Každá ilustrace má vlastní verzi podle obsahu.

```sh
docker compose logs --tail 100 game
docker compose up --build --wait
```

Pro zastavení služby použij `docker compose down`. Pokud stránka funguje, ale místnost nelze vytvořit, ověř v síťovém panelu prohlížeče připojení `/socket` se stavem 101 a původní `Host` na proxy. Pokud spojení funguje jen přes server, zkus pro kontrolu druhé zařízení na jiné síti a prověř nastavení STUN.

## Automatické nasazení přes Cloudflare Tunnel

Produkční server používá samostatnou síť Dockeru `naprodej`. V tunelu obsluhovaném kontejnerem `cloudflared` nastav pro zvolenou doménu službu **HTTP** s cílem **`naprodej:3000`**. Ponech původní hlavičku `Host`. Hra nepublikuje žádný port na hostiteli.

Změny připrav lokálně a pushni do `main`. [GitHub Actions](https://github.com/Dolenek/NaProdej/actions/workflows/deploy.yml) spustí jednotkové testy, sestavení aplikace, Playwright v Chromiu a zkoušku nasazení v izolovaném projektu Dockeru. Po úspěchu posunou větev `deploy` na ověřený commit. Tuto větev nech spravovat výhradně workflow. Přepsání historie může zabránit jejímu posunu.

Server kontroluje `deploy` každou minutu. Novou verzi sestaví za běhu hry a před spuštěním znovu ověří, že je stále aktuální. **Přepnutí kontejneru ukončí všechny online místnosti i během partie.** Úspěšný výsledek na GitHubu potvrzuje předání verze k nasazení. Běžící verzi a stav kontroly `/healthz` ověř na serveru.

```sh
systemctl list-timers naprodej.timer
journalctl -u naprodej.service -n 50 --no-pager
docker inspect -f '{{.Config.Image}} {{.State.Health.Status}}' naprodej-game-1
docker logs --tail 50 naprodej-game-1
```

### První instalace a změny konfigurace

Na Linuxu se systemd, Gitem, příkazem `flock`, Dockerem s podporou `network connect --gw-priority` a Compose s podporou `!reset` spusť jako správce následující příkazy. Kontejner `cloudflared` už musí běžet. Server potřebuje odchozí přístup k veřejnému repozitáři, Docker Hubu a npm.

```sh
git clone --branch deploy --single-branch --depth 1 https://github.com/Dolenek/NaProdej.git
cd NaProdej
bash deploy/install.sh
```

Instalátor zkopíruje konfiguraci a skript do `/opt/naprodej` a zapne časovač. Automatické aktualizace mění obraz aplikace. Po úpravě skriptů, jednotek systemd nebo Compose zkontroluj změny v ověřené verzi a spusť instalátor z této verze znovu. Při každé kontrole se obnoví i případné chybějící připojení kontejneru `cloudflared` k síti hry.

### Návrat k předchozí verzi

Chyba při sestavení ponechá běžící hru beze změny. Když nový kontejner neprojde kontrolou zdraví, server automaticky obnoví poslední funkční verzi, pokud ji má. Odmítnutý commit přeskočí až do další změny. Soubor `/opt/naprodej/revisions` obsahuje aktuální a předchozí úspěšný commit.

Pro ruční návrat spusť po skončení probíhající aktualizace následující příkaz. Časovač přeskočí odvolanou verzi a další ověřený commit nasadí automaticky.

```sh
sudo bash /opt/naprodej/update.sh rollback
```
