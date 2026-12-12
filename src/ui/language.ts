import { createContext, useContext } from 'react'
import type { Failure } from '../net/protocol'

export type Language = 'cs' | 'en'
export const LanguageContext = createContext<Language>('cs')

export function useText() {
  const language = useContext(LanguageContext)
  const t = (cs: string, en: string) => (language === 'cs' ? cs : en)
  const money = (bills: number) =>
    language === 'cs'
      ? (bills * 1000).toLocaleString('cs-CZ') + '\u00a0$'
      : '$' + (bills * 1000).toLocaleString('en-US')
  return { language, t, money }
}

export const estateNames: [string, string][] = [
  ['Kůlna', 'Tool shed'],
  ['Na kolech', 'Caravan'],
  ['Strážní budka', 'Watch hut'],
  ['U vody', 'Fishing shack'],
  ['V korunách', 'Treehouse'],
  ['Maringotka', 'Wagon'],
  ['Na samotě', 'Log cabin'],
  ['Na vlnách', 'Houseboat'],
  ['U vinice', 'Wine cellar'],
  ['Mlýnská', 'Windmill'],
  ['U trati', 'Rail station'],
  ['Pekárna', 'Bakery'],
  ['Chalupa', 'Farmstead'],
  ['U majáku', 'Lighthouse'],
  ['Na náměstí', 'Townhouse'],
  ['Penzion', 'Guesthouse'],
  ['Vila Slunce', 'Sun villa'],
  ['U radnice', 'Town hall'],
  ['Kino', 'Cinema'],
  ['Palmový dům', 'Palm house'],
  ['Pivovar', 'Brewery'],
  ['U řeky', 'Riverside flats'],
  ['Lázně', 'Grand spa'],
  ['Na skále', 'Cliff villa'],
  ['Divadlo', 'Royal theatre'],
  ['Mrakodrap', 'Skyscraper'],
  ['Zámek', 'Château'],
  ['Horský hotel', 'Alpine hotel'],
  ['Hrad', 'Hilltop castle'],
  ['Ostrov snů', 'Private island'],
]

export const messages: Record<Failure | 'stale' | 'timeout', [string, string]> = {
  notFound: ['Tuhle místnost jsme nenašli. Zkontroluj kód.', 'Room not found. Check the code.'],
  expired: [
    'Platnost připojení vypršela. Otevři novou pozvánku.',
    'Your session expired. Open a new invite.',
  ],
  started: [
    'Partie už běží nebo je hostitel offline.',
    'The game has started or the host is away.',
  ],
  full: ['U tohoto stolu už není místo.', 'This table is full.'],
  closed: ['Hostitel ukončil místnost.', 'The host closed this room.'],
  removed: ['Tvoje místo už není dostupné.', 'Your seat is no longer available.'],
  duplicate: ['Hra je otevřená v jiném okně.', 'The game is open in another tab.'],
  invalid: ['Zkontroluj přezdívku a kód.', 'Check your nickname and code.'],
  version: ['Hra má novou verzi. Obnov stránku.', 'The game has been updated. Refresh this page.'],
  busy: ['Server je vytížený. Zkus to za chvíli.', 'The server is busy. Try again shortly.'],
  unavailable: [
    'Spojení se nezdařilo. Zkontroluj internet nebo si zahraj sólo.',
    'Connection failed. Check your network or try a solo game.',
  ],
  storage: [
    'Ukládání v prohlížeči není dostupné. Nezavírej stránku.',
    'Browser storage is unavailable. Keep this page open.',
  ],
  stale: [
    'Stůl se mezitím změnil. Zkontroluj svůj tah.',
    'The table has changed. Check your move.',
  ],
  timeout: [
    'Tah se nepotvrdil. Zkontroluj stav stolu.',
    'Move not confirmed. Check the current table.',
  ],
}
