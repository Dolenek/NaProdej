import { useState, useEffect, useSyncExternalStore } from 'react'
import { LoaderCircle, LogOut, X } from 'lucide-react'
import { MotionConfig } from 'motion/react'
import { session } from './net/session'
import { preference, remember } from './net/save'
import { LanguageContext, messages, useText } from './ui/language'
import type { Language } from './ui/language'
import { unlockSound } from './ui/sound'
import './ui/base.css'
import { Dialog, Header, Rules } from './ui/Common'
import { Home } from './ui/Home'
import { Lobby } from './ui/Lobby'
import { Board, PhaseTitle } from './ui/Board'

export function App() {
  const [language, setLanguage] = useState<Language>(() =>
    preference('language') === 'en' ? 'en' : 'cs',
  )
  useEffect(() => {
    document.documentElement.lang = language
    document.title =
      language === 'cs'
        ? 'NaProdej · Online dražba nemovitostí'
        : 'NaProdej · Property auction game'
    remember('language', language)
  }, [language])
  return (
    <MotionConfig reducedMotion="user">
      <LanguageContext.Provider value={language}>
        <GameApp toggleLang={() => setLanguage(language === 'cs' ? 'en' : 'cs')} />
      </LanguageContext.Provider>
    </MotionConfig>
  )
}

function GameApp({ toggleLang }: { toggleLang: () => void }) {
  const [dialog, open] = useState<'rules' | 'exit' | null>(null)
  const { t } = useText()
  const { status, view, routes, deadline, pending, error, inviteCode } = useSyncExternalStore(
    session.subscribe,
    session.read,
  )
  useEffect(() => {
    void session.init()
  }, [])
  useEffect(() => {
    if (status === 'home') open(null)
  }, [status])
  useEffect(() => {
    if (!error || error === 'storage') return
    const timeout = setTimeout(() => session.dismiss(), 6000)
    return () => clearTimeout(timeout)
  }, [error])

  const host = view?.seat === 0 && view.code !== 'solo'
  const home = status === 'home'
  const leave = () => {
    open(null)
    session.leave()
  }
  const active = status === 'online' && view
  const playing = active && view.game
  return (
    <div
      className={'app ' + (playing ? 'at-table' : 'town')}
      onPointerDown={unlockSound}
      onKeyDown={unlockSound}
    >
      <Header
        home={!active}
        rules={() => open('rules')}
        toggleLang={toggleLang}
        exit={() => open('exit')}
      >
        {playing && <PhaseTitle game={playing} count={view.players.length} />}
      </Header>
      {home ? (
        <Home inviteCode={inviteCode} />
      ) : active ? (
        playing ? (
          <Board key={view.match} view={view} game={playing} pending={pending} />
        ) : (
          <Lobby view={view} routes={routes} />
        )
      ) : (
        <Connection
          status={status}
          deadline={deadline}
          exit={() => (view ? open('exit') : session.leave())}
        />
      )}
      {error && (
        <aside role="alert" className="toast">
          {t(...messages[error])}
          <button
            className="icon-btn plain"
            aria-label={t('Skrýt', 'Dismiss')}
            onClick={() => session.dismiss()}
          >
            <X size={18} />
          </button>
        </aside>
      )}
      {dialog === 'rules' && (
        <Dialog title={t('Pravidla hry', 'How to play')} close={() => open(null)}>
          <Rules />
        </Dialog>
      )}
      {dialog === 'exit' && (
        <Dialog
          title={
            host
              ? t('Ukončit místnost?', 'Close room?')
              : t('Odejít od stolu?', 'Leave this table?')
          }
          close={() => open(null)}
        >
          <div className="exit-content">
            <p>
              {host
                ? t(
                    'Jsi hostitel. Odchodem uzavřeš místnost všem hráčům.',
                    'You are the host. Leaving will close the room for everyone.',
                  )
                : t(
                    'Po odchodu se už na své místo v téhle partii nevrátíš.',
                    'You will give up your seat in this game.',
                  )}
            </p>
            <div className="confirm-row">
              <button className="btn secondary" onClick={() => open(null)}>
                {t('Zůstat', 'Stay')}
              </button>
              <button className="btn primary" data-testid="leave" onClick={leave}>
                <LogOut size={18} />
                {t('Odejít', 'Leave')}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  )
}

function Connection({
  status,
  deadline,
  exit,
}: {
  status: string
  deadline?: number
  exit: () => void
}) {
  const { t } = useText()
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [])
  const seconds = Math.max(0, Math.ceil(((deadline ?? 0) - now) / 1000))
  return (
    <main className="loading paper">
      <LoaderCircle className="spinner" size={40} />
      <h2 role="status">
        {status === 'waiting'
          ? t('Čekáme na hostitele', 'Waiting for host')
          : status === 'retry'
            ? t('Obnovuji spojení…', 'Reconnecting…')
            : t('Připojuji ke stolu…', 'Joining the table…')}
      </h2>
      {status === 'waiting' && (
        <p>
          {t(
            'Partie je pozastavená. Na návrat hostitele zbývá ',
            'The game is paused. Time left for the host to return ',
          )}
          <b>
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
          </b>
        </p>
      )}
      <button className="btn secondary" onClick={exit}>
        {t('Zpět do menu', 'Back to menu')}
      </button>
    </main>
  )
}
