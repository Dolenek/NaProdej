import { useId } from 'react'
import { useText, estateNames } from './language'

const colors = ['#ffc03a', '#7fcbcf', '#f8875e', '#9fbf6f', '#eda4ab', '#b4a1db']
const skins = ['#f5ad72', '#c7794d', '#ffcb92', '#864232', '#db8c56', '#ffbf83']

export function Avatar({ index, bot = false }: { index: number; bot?: boolean }) {
  const id = useId()
  const color = colors[index]
  const skin = skins[index]
  const hair = ['#322838', '#172e43', '#d74623', '#151d30', '#342121', '#f2a019'][index]
  return (
    <svg className="avatar" viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <clipPath id={id}>
          <circle cx="32" cy="32" r="31" />
        </clipPath>
      </defs>
      <g clipPath={'url(#' + id + ')'} fill="#112d3b">
        <path d="M0 0h64v64H0z" fill={color} />
        {bot ? (
          <g stroke="#112d3b" strokeWidth="2.4">
            <path d="M32 9v9" />
            <circle cx="32" cy="9" r="3" fill="#fe642d" />
            <rect x="6" y="27" width="52" height="14" rx="4" fill="#fd6039" />
            <rect x="15" y="49" width="34" height="22" rx="9" fill="#f3e7c4" />
            <rect x="11" y="16" width="42" height="34" rx="9" fill="#fff5d8" />
            <rect x="16" y="24" width="32" height="15" rx="7" />
            <g fill={color} stroke="none">
              <circle cx="24" cy="31" r="4" />
              <circle cx="40" cy="31" r="4" />
            </g>
            <path d="M26 43q6 4 12 0" fill="none" strokeLinecap="round" />
            <circle cx="32" cy="59" r="4" fill={color} />
          </g>
        ) : (
          <>
            <path d="M12 37Q8 9 31 8q23-1 21 29l4 14H10Z" fill={hair} />
            <path d="M6 69q3-19 25-19t28 19" fill={index % 2 ? '#e04328' : '#12344b'} />
            <path d="M20 53l12-4 12 4-6 10-6-5-6 5Z" fill="#fff7df" />
            <path d="M26 43h12v10l-6 5-6-5" fill={skin} />
            <circle cx="16" cy="35" r="5" fill={skin} />
            <circle cx="48" cy="35" r="5" fill={skin} />
            <rect x="17" y="13" width="30" height="37" rx="15" fill={skin} />
            {[
              <path
                key="a"
                d="M13 30Q8 24 11 15Q12 8 21 9Q38-4 51 9Q58 22 46 32L42 18Q21 27 17 21L17 32Z"
              />,
              <path
                key="b"
                d="M8 28Q5 21 12 17Q9 8 19 8Q28 0 36 6Q49 3 49 15Q61 19 53 33L46 29Q39 28 37 19Q28 27 13 30Z"
              />,
              <path key="c" d="M12 33Q4 6 29 6Q39-1 46 9Q59 13 48 34L44 25Q29 23 24 16L17 31Z" />,
              <path key="d" d="M13 30Q11 2 32 4Q53 3 51 30L45 26L44 19L19 19L17 30Z" />,
              <path
                key="e"
                d="M14 35Q3 22 13 13Q6 1 28 3Q41 1 45 12Q58 12 49 32L41 21Q19 27 18 23L17 34Z"
              />,
              <path
                key="f"
                d="M12 33Q7 7 28 8Q33-1 47 7Q56 19 49 29L45 26L38 17Q32 24 21 21L17 34Z"
              />,
            ].map((shape, i) =>
              index === i ? (
                <g key={i} fill={hair}>
                  {shape}
                </g>
              ) : null,
            )}
            {index === 3 && <path d="M10 15Q24-1 44 8L53 17L11 21Z" fill="#ef5b32" />}
            <g stroke="#172c3c" strokeWidth="2.3" fill="none" strokeLinecap="round">
              <path d="M24 32v2m16-2v2m-13 8q5 5 10 0" />
              {(index === 0 || index === 4) && (
                <>
                  <circle cx="24" cy="33" r="6" />
                  <circle cx="40" cy="33" r="6" />
                  <path d="M30 33h4" />
                </>
              )}
            </g>
            {index === 5 && <path d="M20 41q9 0 12-4 3 4 12 4-3 6-12 1-9 5-12-1" fill={hair} />}
          </>
        )}
      </g>
    </svg>
  )
}

declare const __ESTATE_IMAGES__: string[]

export function PropertyCard({
  value,
  locked = false,
  src = __ESTATE_IMAGES__[value - 1],
}: {
  value: number
  locked?: boolean
  src?: string
}) {
  const { t } = useText()
  const label = t(...estateNames[value - 1])
  return (
    <span className="property-card" data-home={value}>
      <img alt="" draggable="false" width={480} height={480} src={src} />
      <strong className="property-rank">{value}</strong>
      <span className="property-label">{label}</span>
      {locked && (
        <span className="card-back" aria-hidden="true">
          <svg
            viewBox="0 0 100 100"
            fill="none"
            stroke="currentColor"
            strokeLinejoin="round"
            strokeWidth="3"
          >
            <path d="M50 3 97 50 50 97 3 50Z" fill="#114456" />
            <path d="M50 10 90 50 50 90 10 50Z" strokeWidth="1.5" />
            <path d="M31 49v16h38V49L50 35Z" fill="#fff5d5" stroke="none" />
            <path d="M23 51 50 28 62 38v-6h6v11l9 8" stroke="#ffbf3e" strokeWidth="6" />
            <circle cx="50" cy="50" r="5" fill="#114456" stroke="none" />
            <path d="M50 50v12" stroke="#114456" strokeWidth="5" />
            <path d="M44 76h12m-5-3v6" strokeWidth="2" />
          </svg>
        </span>
      )}
    </span>
  )
}

export function Bills({ count }: { count: number }) {
  const { money } = useText()
  return (
    <div className="bills" aria-hidden="true">
      <span className="bill">
        <svg viewBox="0 0 50 50" fill="currentColor">
          <circle cx="25" cy="25" r="23" fill="none" stroke="currentColor" strokeWidth="2" />
          <path
            d="M12 38h26v-2H12Zm2-4h22V20l-11-8-11 8Zm4-2v-8h3v8Zm6 0v-8h3v8Zm6 0v-8h3v8Z"
            fillRule="evenodd"
          />
          <path d="M10 22 25 10 40 22M14 34h22" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
        {money(1)}
      </span>
      × {count}
    </div>
  )
}

export function Cheque({ value }: { value: number }) {
  const { t, money } = useText()
  return (
    <div className={'cheque' + (value === 0 ? ' void' : '')} data-check={value}>
      <span>{t('Šek', 'Check')}</span>
      <strong>{money(value)}</strong>
      <span className="signature">{value === 0 ? t('Neplatný', 'Void') : 'NP'}</span>
    </div>
  )
}
