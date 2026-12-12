import { useState } from 'react'
import { ArrowRight, Bot, Check, Copy, Crown, Link2, Plus, Users, X } from 'lucide-react'
import type { TableView } from '../game/table'
import { paused } from '../game/table'
import { session } from '../net/session'
import { invite } from '../net/save'
import type { Route } from '../net/transport'
import { Avatar } from './Illustrations'
import { Variant } from './Common'
import { useText } from './language'
import './lobby.css'

export function Lobby({ view, routes }: { view: TableView; routes: Record<string, Route> }) {
  const { t } = useText()
  const { code, players, seat, mode } = view
  const host = seat === 0
  const [copied, confirm] = useState('')
  const [manual, setManual] = useState('')
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      confirm(value)
      setManual('')
      setTimeout(() => confirm(''), 2000)
    } catch {
      setManual(value)
    }
  }
  const link = invite(code)
  const wait = paused(view)
  const size = players.length
  const ready = size >= 3 && !wait
  return (
    <main className="lobby paper">
      <section className="invite-panel">
        <h2>{t('Herní místnost', 'Game room')}</h2>
        <p className="help">
          {t(
            'Pošli ostatním kód nebo odkaz na tenhle stůl.',
            'Share the code or invite link with your friends.',
          )}
        </p>
        <div className="room-actions">
          <button
            className="room-code"
            onClick={() => copy(code)}
            title={t('Kopírovat kód', 'Copy code')}
          >
            <strong data-testid="room-code">{code}</strong>
            {copied === code ? <Check /> : <Copy />}
          </button>
          <button className="btn secondary" onClick={() => copy(link)}>
            {copied === link ? <Check /> : <Link2 />}
            {copied === link
              ? t('Odkaz zkopírován', 'Link copied')
              : t('Kopírovat odkaz', 'Copy invite link')}
          </button>
        </div>
        {manual && (
          <input
            className="copy-text"
            value={manual}
            aria-label={t('Pozvánka', 'Invite')}
            readOnly
            onFocus={(e) => e.target.select()}
            autoFocus
          />
        )}
        <Variant value={mode} onChange={host ? (value) => session.setMode(value) : undefined} />
        <p className="help host-info">
          {host
            ? t(
                'Jsi hostitel. Nech tuto stránku otevřenou po celou hru.',
                'You are hosting. Keep this page open while playing.',
              )
            : t(
                'Hru řídí prohlížeč hostitele. Hraj s lidmi, kterým věříš.',
                'The host’s browser runs the game. Play with people you trust.',
              )}
        </p>
      </section>
      <section className="roster">
        <div className="roster-heading">
          <h3>
            <Users />
            {t('Hráči', 'Players')} <span>{size}/6</span>
          </h3>
          {host && size < 6 && (
            <button className="plain-text" data-testid="add-bot" onClick={() => session.bot()}>
              <Plus size={18} />
              {t('Přidat bota', 'Add bot')}
            </button>
          )}
        </div>
        <ol className="lobby-list">
          {players.map((p, i) => {
            const route = host ? routes[p.id] : i === 0 ? routes.host : undefined
            return (
              <li key={p.id} data-testid="lobby-player">
                <Avatar index={p.avatar} bot={p.bot} />
                <div className="lobby-player">
                  <strong title={p.name}>{p.name}</strong>
                  {i === seat && <span>{t('ty', 'you')}</span>}
                  {i === 0 && (
                    <Crown size={18} fill="var(--gold)" aria-label={t('Hostitel', 'Host')} />
                  )}
                  {p.bot && <Bot size={16} aria-label="Bot" />}
                </div>
                {p.offlineSince !== null ? (
                  <small className="away">Offline</small>
                ) : (
                  route && (
                    <small data-testid="route" data-route={route}>
                      {route === 'direct' ? t('Přímo', 'Direct') : t('Přes server', 'Relay')}
                    </small>
                  )
                )}
                {host && i > 0 && (
                  <button
                    className="icon-btn plain"
                    aria-label={t('Odebrat ', 'Remove ') + p.name}
                    onClick={() => session.remove(p.id)}
                  >
                    <X size={19} />
                  </button>
                )}
              </li>
            )
          })}
          {Array.from({ length: 6 - size }, (_, i) => (
            <li className="empty-seat" key={i}>
              <div />
              <span>{t('Volné místo', 'Open seat')}</span>
            </li>
          ))}
        </ol>
        <div className="lobby-start">
          {host ? (
            <>
              {!ready && (
                <p className="help">
                  {wait
                    ? t('Čekání na odpojené hráče', 'Waiting for disconnected players')
                    : t(
                        'Potřebuješ alespoň 3 hráče. Přidej bota nebo pozvi přátele.',
                        'You need at least 3 players. Add a bot or invite friends.',
                      )}
                </p>
              )}
              <button
                className="btn primary"
                data-testid="start"
                disabled={!ready}
                onClick={() => session.start()}
              >
                {t('Začít hru', 'Start game')}
                <ArrowRight />
              </button>
            </>
          ) : (
            <p className="waiting-start">
              {t('Čekáme, až hostitel spustí hru…', 'Waiting for the host to start…')}
            </p>
          )}
        </div>
      </section>
    </main>
  )
}
