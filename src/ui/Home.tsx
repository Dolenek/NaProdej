import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  Clock3,
  Dices,
  DoorOpen,
  Pencil,
  Plus,
  RotateCcw,
  Users,
} from 'lucide-react'
import { motion } from 'motion/react'
import type { Mode } from '../game/engine'
import { defaultProfile, session } from '../net/session'
import { identity } from '../net/protocol'
import { recentTable } from '../net/save'
import { Brand } from './Brand'
import { Avatar, PropertyCard } from './Illustrations'
import { Dialog, Variant } from './Common'
import { useText } from './language'

export function Home({ inviteCode }: { inviteCode?: string }) {
  const { t } = useText()
  const [profile, setProfile] = useState(defaultProfile)
  const [page, setPage] = useState<'main' | 'join' | 'solo'>(inviteCode ? 'join' : 'main')
  const [code, setCode] = useState(inviteCode ?? '')
  const [count, setCount] = useState(3)
  const [mode, setMode] = useState<Mode>('classic')
  const [avatars, showAvatars] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const [recent, setRecent] = useState('')
  useEffect(() => {
    void recentTable().then(setRecent)
  }, [])
  const suggested = t('Hráč', 'Player') + ' ' + (profile.avatar + 1)
  const enter = (action: 'create' | 'join' | 'solo') => {
    const current = { ...profile, name: profile.name.trim() || suggested }
    if (!identity.safeParse(current).success) {
      setInvalid(true)
      return
    }
    session.enter(current, action, action === 'join' ? code : undefined, mode, count)
  }
  const shuffle = () => {
    const names = t(
      'Ferda,Amálie,Jetel,Šimon,Švestka,Bublina,Hugo,Mína,Fany,Láďa,Zorka,Eliška',
      'Felix,Minnie,Clover,Sam,Peach,Bubbles,Hugo,Milo,Finn,Lou,Dot,June',
    )
      .split(',')
      .filter((n) => n !== profile.name)
    setProfile({ ...profile, name: names[Math.floor(Math.random() * names.length)] })
    setInvalid(false)
  }
  return (
    <main className={'landing ' + page}>
      <section className="box-art" aria-label="NaProdej">
        <h1>
          <Brand />
        </h1>
        <div className="intro-meta">
          <span>
            <Users />
            {t('3–6 hráčů', '3–6 players')}
          </span>
          <span>
            <Clock3 />
            20 min
          </span>
        </div>
        <div className="fan" aria-hidden="true">
          {[1, 17, 28].map((n, i) => (
            <motion.div
              key={n}
              className={'fan-' + i}
              initial={{ y: 24, opacity: 0, rotate: 0 }}
              animate={{ y: 0, opacity: 1, rotate: [-15, -2, 13][i] }}
              transition={{ type: 'spring', damping: 17, stiffness: 150, delay: 0.08 * i }}
            >
              <PropertyCard value={n} />
            </motion.div>
          ))}
        </div>
      </section>
      <section className="paper entry">
        {page !== 'main' && (
          <div className="subheading">
            <button
              className="icon-btn plain"
              aria-label={t('Zpět', 'Back')}
              onClick={() => {
                setPage('main')
                session.dismiss()
                history.replaceState(null, '', location.pathname)
              }}
            >
              <ArrowLeft />
            </button>
            <h2>
              {page === 'join'
                ? t('Připojit se', 'Join a room')
                : t('Hra s počítačem', 'Play with bots')}
            </h2>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            enter(page === 'main' ? 'create' : page)
          }}
        >
          <div className="profile">
            <button
              type="button"
              className="profile-pic"
              aria-label={t('Změnit avatar', 'Change avatar')}
              onClick={() => showAvatars(true)}
            >
              <Avatar index={profile.avatar} />
              <span>
                <Pencil size={14} />
              </span>
            </button>
            <div className="name-field">
              <label htmlFor="nickname" className="field-label">
                {t('Tvoje přezdívka', 'Your nickname')}
              </label>
              <div className="input-shell">
                <input
                  id="nickname"
                  placeholder={suggested}
                  value={profile.name}
                  maxLength={18}
                  autoComplete="nickname"
                  aria-invalid={invalid}
                  onChange={(e) => {
                    setProfile({ ...profile, name: e.target.value })
                    setInvalid(false)
                  }}
                />
                <button
                  type="button"
                  className="icon-btn plain"
                  title={t('Náhodná přezdívka', 'Random nickname')}
                  aria-label={t('Náhodná přezdívka', 'Random nickname')}
                  onClick={shuffle}
                >
                  <Dices size={22} />
                </button>
              </div>
            </div>
          </div>
          {invalid && (
            <p role="alert">
              {t('Použij běžná písmena a čísla.', 'Use regular letters and numbers.')}
            </p>
          )}
          {page === 'main' ? (
            <>
              {recent && (
                <button
                  type="button"
                  className="btn resume"
                  data-testid="resume"
                  onClick={() => void session.resume(recent)}
                >
                  <RotateCcw />
                  {recent === 'solo'
                    ? t('Pokračovat proti počítači', 'Resume solo game')
                    : t('Zpět ke stolu ', 'Rejoin table ') + recent}
                </button>
              )}
              <div className="rule-line" />
              <button className="btn primary" data-testid="create">
                <Plus />
                {t('Vytvořit místnost', 'Create room')}
              </button>
              <button
                className="btn navy"
                data-testid="join-menu"
                type="button"
                onClick={() => setPage('join')}
              >
                <DoorOpen />
                {t('Připojit se', 'Join a room')}
              </button>
              <div className="or">{t('nebo', 'or')}</div>
              <button
                className="btn secondary"
                data-testid="solo-menu"
                type="button"
                onClick={() => setPage('solo')}
              >
                <Bot />
                {t('Hrát proti počítači', 'Play with bots')}
              </button>
            </>
          ) : page === 'join' ? (
            <>
              <div className="code-field">
                <label className="field-label" htmlFor="code">
                  {t('Kód místnosti', 'Room code')}
                </label>
                <input
                  id="code"
                  className="code"
                  type="text"
                  inputMode="numeric"
                  placeholder="000000"
                  autoFocus={!code}
                  required
                  pattern="[0-9]{6}"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </div>
              <button className="btn primary" data-testid="join" disabled={code.length !== 6}>
                {t('Přisednout ke stolu', 'Join table')}
                <ArrowRight />
              </button>
            </>
          ) : (
            <>
              <div>
                <p className="field-label">
                  {t('Počet hráčů včetně tebe', 'Players including you')}
                </p>
                <div className="choice-row">
                  {[3, 4, 5, 6].map((n) => (
                    <button
                      type="button"
                      key={n}
                      aria-pressed={count === n}
                      onClick={() => setCount(n)}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
              <Variant value={mode} onChange={setMode} />
              <button className="btn primary" data-testid="solo">
                {t('Začít hru', 'Start game')}
                <ArrowRight />
              </button>
            </>
          )}
        </form>
      </section>
      {avatars && (
        <Dialog title={t('Vyber si avatar', 'Choose your avatar')} close={() => showAvatars(false)}>
          <div className="picker">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <button
                className="profile-pic"
                key={i}
                aria-label={'Avatar ' + (i + 1)}
                onClick={() => {
                  setProfile({ ...profile, avatar: i })
                  showAvatars(false)
                }}
              >
                <Avatar index={i} />
                {i === profile.avatar && (
                  <span>
                    <Check size={18} />
                  </span>
                )}
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </main>
  )
}
