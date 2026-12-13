// A brass-banded wooden gavel. The head swings around the end of the handle.
export function AuctionGavel() {
  return (
    <svg className="auction-gavel" viewBox="0 0 88 72" aria-hidden="true">
      <g stroke="#102f42" strokeWidth="2.7" strokeLinejoin="round" strokeLinecap="round">
        <path d="M7 64v-4l5-3v-4h33v4l5 3v4z" fill="#b14b2d" />
        <path d="M8 60h40M13 57h31" fill="none" strokeWidth="2" />
        <path d="M14 54h29" stroke="#ffa548" />
        <g transform="rotate(17 75 37)">
          <g className="gavel-swing">
            <path d="M28 34h28q6 0 14-2l8-1c7 0 7 12 0 12l-8-1q-8-2-14-2H28Z" fill="#da562a" />
            <path d="M40 36h18m12-1 8-1" stroke="#ffca59" strokeWidth="2" />
            <path d="M50 32h6v10h-6z" fill="#fcb92f" />
            <rect x="14" y="24" width="25" height="25" rx="3" fill="#b73e22" />
            <path d="M17 29h18v13H17z" stroke="none" fill="#e3662d" />
            <path d="M13 25h27v6H13zm0 17h27v6H13z" fill="#ffbe30" strokeWidth="2" />
            <path d="M20 26v4m0 14v3" stroke="#fff1bc" strokeWidth="4" strokeLinecap="butt" />
            <rect x="10" y="19" width="33" height="7" rx="3" fill="#ed6333" />
            <rect x="10" y="47" width="33" height="6" rx="3" fill="#b94a28" />
            <path d="M15 22h15m-14 28h6" stroke="#ffc37b" strokeWidth="2" />
            <path d="M20 34v5" stroke="#ffaf54" strokeWidth="3" />
          </g>
        </g>
        <path
          className="gavel-rays"
          d="M-1 37l6 7M9 29l-1 10m41 9 10-1m-6 10 8 3"
          strokeWidth="3.3"
          fill="none"
        />
      </g>
    </svg>
  )
}
