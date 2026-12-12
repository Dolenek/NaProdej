import { useId } from 'react'

// Hand-lettered sign. A single set of outlines forms the enamel face and
// offset ink layers, including at the much smaller size used during play.
export function Brand() {
  const id = useId()
  const na =
    'M0 100V0H23L46 51V0H68V100H46L22 48V100Z M74 100L94 0H128L147 100H122L119 81H100L97 100ZM103 63H116L110 22Z'
  const prodej = [
    'M172 100V0H207Q239 0 239 34T207 68H197V100ZM197 48H204Q214 48 214 34T204 20H197Z',
    'M247 100V0H282Q315 0 315 32Q315 52 302 59L319 100H292L279 65H272V100ZM272 46H281Q290 46 290 33T281 20H272Z',
    'M323 32Q323 -2 358 -2Q393 -2 393 32V68Q393 102 358 102Q323 102 323 68ZM348 31V69Q348 81 358 81Q368 81 368 69V31Q368 19 358 19Q348 19 348 31Z',
    'M402 100V0H436Q473 0 473 36V64Q473 100 436 100ZM427 79H434Q448 79 448 64V36Q448 21 434 21H427Z',
    'M482 100V0H542V21H507V39H536V59H507V79H543V100Z',
    'M550 70V59H574V71Q574 81 582 81Q590 81 590 71V0H615V69Q615 102 581 102Q550 102 550 70Z',
  ].join(' ')
  return (
    <svg
      className="brand"
      role="img"
      aria-label="NaProdej"
      viewBox="0 0 676 203"
      fillRule="evenodd"
      strokeLinejoin="round"
    >
      <defs>
        <path id={id} d={na + ' ' + prodej} />
      </defs>
      <g transform="translate(40 73) skewY(-4) skewX(-6)">
        <g stroke="#102f42" strokeWidth="17" fill="#102f42">
          <path d="M-5 -14L64 -54L95 -36V-50H114V-24L141 -9L143 5H-5Z" />
          <use href={'#' + id} transform="translate(-4 11)" />
          <use href={'#' + id} />
        </g>
        <path d="M-4 -14L64 -54L95 -36V-50H114V-25L141 -9L140 -5L62 -35L-4 -7Z" fill="#fb5a32" />
        <path d="M57 -25h14v14H57Z" fill="#ffe490" />
        <path d={na} fill="#ffc33a" />
        <path d={prodej} fill="#fff3cd" />
        <path d="M-4 -14L64 -54L95 -36" stroke="#ffaf4c" strokeWidth="4" fill="none" />
        <path
          d="M641 7l12 -11m-9 32 19 1m-21 17 10 8"
          stroke="#102f42"
          strokeWidth="7"
          strokeLinecap="round"
          fill="none"
        />
      </g>
    </svg>
  )
}
