import type { ButtonHTMLAttributes } from 'react'
import { useText } from './language'
import { AuctionGavel } from './AuctionGavel'
import { playSound } from './sound'
import './tickets.css'

function RoomKey() {
  return (
    <svg
      className="room-key"
      viewBox="0 0 88 72"
      aria-hidden="true"
      fill="none"
      stroke="#102f42"
      strokeWidth="2.7"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <g className="key-swing">
        <path d="m55 21 9 2 17 21q2 2-1 4L66 59q-2 2-4-1L48 35l-1-9Z" fill="#de4a29" />
        <path d="m62 44 5 6 6-5-5-6m-10 5 2-9 10 1" stroke="#fff3cd" strokeWidth="2.6" />
        <circle cx="55" cy="27" r="3" fill="#ffcb4a" strokeWidth="2" />
        <path d="M50 24C46 16 53 6 65 6c15 0 17 22 2 24" strokeWidth="4" />
        <g transform="rotate(-37 37 37)">
          <path fill="#de7923" d="M-1 34h49v8H22v5h-7v-4H9v8H1l-2-3Z" />
          <path fill="#ffba25" d="M-1 31h52v10H22v4h-7v-5H9v8H1L-1 45Z" />
          <path d="M3 34h34" stroke="#fff2a1" strokeWidth="2.7" />
          <rect x="36" y="27" width="6" height="18" rx="2" fill="#f29b21" />
          <circle cx="57" cy="37" r="17" fill="#dd7824" />
          <circle cx="57" cy="34" r="16" fill="#ffbe2d" />
          <path d="M46 32c1-5 5-9 10-9" stroke="#fff4b7" />
          <circle cx="59" cy="34" r="6" fill="#fff2cf" />
        </g>
        <path d="M65 6q14 1 10 16t-17 5l-3-2" strokeWidth="4" />
        <path d="M69 8q6 2 6 9" stroke="#bce9db" strokeWidth="1.7" />
      </g>
      <path d="m19 8 2 7 6 2-6 2-2 7-2-7-6-2 6-2z" fill="#ffcb42" strokeWidth="2" />
    </svg>
  )
}

function Terminal() {
  return (
    <svg
      className="terminal"
      viewBox="0 0 88 72"
      aria-hidden="true"
      fill="none"
      stroke="#102f42"
      strokeWidth="2.7"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d="M16 5h45l11 6v39l-10 4H16Z" fill="#dfa766" />
      <path d="M67 17v12m2-10v9" strokeWidth="1.8" />
      <rect x="13" y="5" width="49" height="48" rx="5" fill="#ffebbc" />
      <path d="M20 12q16-2 34 0c2 2 2 22 0 23q-16 2-34 0c-2-1-2-21 0-23" fill="#185568" />
      <path d="M23 17v-2l10-1" stroke="#72b4b1" strokeWidth="2" />
      <g className="crt-face" stroke="#8eeee0" strokeWidth="3">
        <path d="M29 20v3m16-3v3" />
        <path d="M31 28h3v2h6v-2h3" strokeWidth="2" />
      </g>
      <path d="M38 43h16" strokeWidth="4" />
      <path d="M21 43h4" stroke="#e74427" strokeWidth="4" />
      <path d="M12 52h50l8 9v5H5v-6Z" fill="#cb9c60" />
      <path d="M12 52h50l8 9H5Z" fill="#ffedbd" />
      <path d="M16 56h27m7 0h8" strokeWidth="1.9" strokeDasharray="2.5 3" />
      <path d="M72 40c14-1 3 14 9 16q5 1 4 5m-8-1 4-2 3 5h-8Z" strokeWidth="2" />
    </svg>
  )
}

type Action = 'create' | 'join-menu' | 'solo-menu' | 'resume'

export function PlayTicket({
  action,
  recent,
  onClick,
  ...button
}: { action: Action; recent?: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const { t } = useText()
  const labels = {
    create: t('Vytvořit místnost', 'Create room'),
    'join-menu': t('Připojit se', 'Join a room'),
    'solo-menu': t('Hrát proti počítači', 'Play with bots'),
    resume:
      recent === 'solo'
        ? t('Dohrát s počítačem', 'Resume solo game')
        : t('Zpět ke stolu ', 'Rejoin table ') + recent,
  }
  return (
    <button
      className={'play-ticket ticket-' + action}
      type="button"
      data-testid={action}
      onClick={(event) => {
        playSound('slide', 0, 0.65)
        onClick?.(event)
      }}
      {...button}
    >
      <span className="ticket-stock">
        <span className="ticket-print">
          <span className="ticket-stub">
            {action === 'resume' ? (
              <svg
                viewBox="0 0 88 72"
                fill="none"
                stroke="var(--ink)"
                strokeWidth="3"
                aria-hidden="true"
              >
                <path
                  d="M9 34 37 6v15c31-3 43 15 38 40-7-14-18-22-38-18v15Z"
                  strokeLinejoin="round"
                  fill="#ffb628"
                />
              </svg>
            ) : action === 'create' ? (
              <AuctionGavel />
            ) : action === 'join-menu' ? (
              <RoomKey />
            ) : (
              <Terminal />
            )}
          </span>
          <span className="ticket-wording">{labels[action]}</span>
          <svg
            className="ticket-pointer"
            aria-hidden="true"
            viewBox="0 0 32 22"
            fill="currentColor"
          >
            <path d="M0 8h19l-5-8h5l13 11-13 11h-5l5-8H0z" />
          </svg>
        </span>
      </span>
    </button>
  )
}
