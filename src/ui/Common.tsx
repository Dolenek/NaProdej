import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  BookOpen,
  Check,
  ChevronDown,
  Globe2,
  Images,
  LogOut,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { homeDeck } from '../game/engine'
import type { Mode } from '../game/engine'
import { PropertyCard } from './Illustrations'
import { useText } from './language'
import { soundOn, toggleSound } from './sound'
import { Brand } from './Brand'

export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const { t } = useText()
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-content">
        <div className="dialog-heading">
          <h2 id={id}>{title}</h2>
          <button className="icon-btn plain" aria-label={t('Zavřít', 'Close')} onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export function Header({
  home,
  rules,
  toggleLang,
  exit,
  children,
}: {
  home: boolean
  rules: () => void
  toggleLang: () => void
  exit: () => void
  children?: ReactNode
}) {
  const [sound, setSound] = useState(soundOn)
  const { t } = useText()
  const mute = sound ? t('Vypnout zvuk', 'Mute') : t('Zapnout zvuk', 'Unmute')
  const book = t('Pravidla hry', 'How to play')
  const locale = t('Switch to English', 'Přepnout do češtiny')
  return (
    <header className={'toolbar' + (home ? ' home-tools' : '')}>
      {home ? (
        <button className="tool book" onClick={rules}>
          <BookOpen />
          {book}
        </button>
      ) : (
        <Brand />
      )}
      {children}
      <nav>
        {!home && (
          <button className="tool" aria-label={book} title={book} onClick={rules}>
            <BookOpen />
          </button>
        )}
        <button
          className="tool"
          title={mute}
          aria-label={mute}
          onClick={() => setSound(toggleSound())}
        >
          {sound ? <Volume2 /> : <VolumeX />}
        </button>
        <button
          className="tool language"
          lang={t('en', 'cs')}
          title={locale}
          aria-label={locale}
          onClick={toggleLang}
        >
          <Globe2 />
          {t('English', 'Česky')}
        </button>
        {!home && (
          <button
            className="tool"
            aria-label={t('Odejít', 'Leave')}
            title={t('Odejít', 'Leave')}
            onClick={exit}
          >
            <LogOut />
          </button>
        )}
      </nav>
    </header>
  )
}

export function Variant({ value, onChange }: { value: Mode; onChange?: (value: Mode) => void }) {
  const { t } = useText()
  return (
    <div className="variant">
      <p className="field-label">{t('Pravidla', 'Rules')}</p>
      <div className="choice-row">
        {(['classic', 'shortage'] as const).map((mode) => (
          <button
            type="button"
            key={mode}
            aria-pressed={mode === value}
            disabled={!onChange}
            onClick={() => onChange?.(mode)}
          >
            {mode === value && <Check size={16} />}
            {mode === 'classic' ? t('Klasika', 'Classic') : t('Někdo ostrouhá', 'One short')}
          </button>
        ))}
      </div>
      <p className="help">
        {value === 'classic'
          ? t(
              'V každé dražbě získá každý hráč jeden dům.',
              'Each player gets a property in every auction.',
            )
          : t(
              'Kdo odstoupí první, získá zpět celou nabídku, ale žádný dům.',
              'First to pass gets a full refund and no property.',
            )}
      </p>
    </div>
  )
}

export function Rules() {
  const { t } = useText()
  const [gallery, showGallery] = useState(false)
  return (
    <article className="rules">
      <p>
        {t(
          'Nakup levně, prodej draze. Vyhrává ten, kdo má na konci nejvíc peněz v hotovosti a na šecích dohromady.',
          'Buy low and sell high. Your final score is the total value of your bills and checks.',
        )}
      </p>
      <p>
        {t(
          'Na tah máš 30 sekund. Když čas vyprší, v dražbě automaticky odstoupíš. Při prodeji se za tebe prodá dům s nejnižším číslem, pokud jsi ještě nepotvrdil svou volbu.',
          'You have 30 seconds to act. When time runs out, you pass in the auction. During a sale, your lowest-numbered property is sold unless you’ve locked in a choice.',
        )}
      </p>
      <details className="catalogue" onToggle={(e) => showGallery(e.currentTarget.open)}>
        <summary>
          <Images size={18} />
          {t('Prohlédnout všech 30 domů', 'Browse all 30 properties')}
          <ChevronDown size={18} />
        </summary>
        {gallery && (
          <div className="catalogue-cards">
            {homeDeck.map((value) => (
              <PropertyCard key={value} value={value} />
            ))}
          </div>
        )}
      </details>
      <h3>{t('Příprava', 'Setup')}</h3>
      <p>
        {t(
          'Ke stolu se vejde 3–6 hráčů včetně botů. Ve hře je 30 domů s čísly 1–30 a 30 šeků. Šeky v hodnotě 2 až 15 tisíc jsou v balíčku vždy dvakrát. Další dva jsou neplatné a nemají žádnou hodnotu. Jedna bankovka má hodnotu 1 000 $.',
          'Play with 3–6 people, including bots. There are 30 properties ranked 1–30 and 30 checks. Each check from $2,000 to $15,000 occurs twice, plus two void checks. Each bill is worth $1,000.',
        )}
      </p>
      <table>
        <tbody>
          <tr>
            <th>{t('Hráčů', 'Players')}</th>
            <td>3</td>
            <td>4</td>
            <td>5</td>
            <td>6</td>
          </tr>
          <tr>
            <th>{t('Bankovek na hráče', 'Bills per player')}</th>
            <td>28</td>
            <td>21</td>
            <td>16</td>
            <td>14</td>
          </tr>
          <tr>
            <th>{t('Dražeb v klasice', 'Classic auctions')}</th>
            <td>10</td>
            <td>7</td>
            <td>6</td>
            <td>5</td>
          </tr>
        </tbody>
      </table>
      <p>
        {t(
          'Oba balíčky se promíchají zvlášť. Při čtyřech hráčích se v klasice skrytě odeberou dvě karty z každého balíčku. Začíná náhodně vybraný hráč.',
          'The two decks are shuffled separately. In a four-player classic game, two cards from each deck are secretly removed. A random player starts.',
        )}
      </p>
      <h3>{t('1. Dražba domů', '1. Bidding for properties')}</h3>
      <p>
        {t(
          'Na stole je jeden dům na hráče. V tahu buď zvedni nejvyšší nabídku alespoň o jednu bankovku, nebo odstup. První nabídka začíná na 1 000 $. Při zvýšení jen doplácíš rozdíl. Hraje se po směru hodinových ručiček.',
          'One property per player is on the table. On your turn, raise the highest bid by at least one bill or pass. Bidding starts at $1,000. To raise, add the difference. Turns move clockwise.',
        )}
      </p>
      <p>
        {t(
          'Při odstoupení bereš nejnižší zbývající dům a zpět polovinu své nabídky zaokrouhlenou dolů. Z pěti bankovek se ti vrátí dvě. Do téhle dražby už se nevrátíš. Pokud nemůžeš přihodit, musíš odstoupit.',
          'Passing gets you the lowest remaining property and half your bid back, rounded down. From five bills you get two back. You are out until the next auction. If you cannot raise, you must pass.',
        )}
      </p>
      <p>
        {t(
          'Poslední hráč zaplatí celou svou nabídku, bere nejvyšší dům a začne příští dražbu. Jakmile jsou všechny domy rozdělené, začíná prodej.',
          'The last player pays their full bid, takes the highest property and starts the next auction. Once all properties have been bought, selling begins.',
        )}
      </p>
      <h3>{t('2. Prodej za šeky', '2. Selling for checks')}</h3>
      <p>
        {t(
          'Na stole se objeví šek pro každého prodávajícího. Všichni tajně vyberou a potvrdí jeden dům. Karty se otočí současně. Nejvyšší dům získá nejvyšší šek, druhý druhý nejvyšší a tak dál. Prodaný dům už nelze použít.',
          'One check appears per seller. Everyone secretly picks and locks in one property. Cards are revealed together. The highest property earns the highest check, the second earns the next, and so on. Each property sells once.',
        )}
      </p>
      <p>
        {t(
          'Po posledním prodeji rozhoduje součet šeků a nevyužitých bankovek. Při shodě vyhrává vyšší hotovost. Pokud je stejná, vítězství se dělí.',
          'After the final sale, add checks and unspent bills. Ties go to the player with more bills left. If still tied, the players share the win.',
        )}
      </p>
      <h3>{t('Varianta „Někdo z nás ostrouhá!“', 'Variant “One short”')}</h3>
      <p>
        {t(
          'Ve třech se z každého balíčku odebere deset karet, v pěti dvě. Ve čtyřech a šesti se hraje se všemi. Draží se vždy o jeden dům méně, než je hráčů. Kdo odstoupí první, dostane zpět celou nabídku a žádný dům.',
          'With three players, remove ten cards from each deck. With five, remove two. With four or six, use them all. Each auction has one fewer property than players. The first to pass gets their entire bid back and no property.',
        )}
      </p>
      <p>
        {t(
          'Při prodeji dostane šek jen hráč, který ještě má co prodat. Pokud zbývá jediný prodávající, získá všechny zbylé šeky.',
          'Only players with cards take part in each sale. When a single seller remains, they get all remaining checks.',
        )}
      </p>
      <p className="attribution">
        {t('Návrh původní hry', 'Original game design')} · Stefan Dorra · IELLO / TLAMA games 2023
      </p>
    </article>
  )
}
