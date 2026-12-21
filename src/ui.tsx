import type { ReactNode } from 'react'

// The brand mark: plum square, butter sun, a sundog pixel either side.
export function Logo({ size }: { size: number }) {
  const B = '#FFE29A'
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      <rect width="16" height="16" rx="3" fill="#3B2F5B" />
      <rect x="5" y="5" width="6" height="6" fill={B} />
      <rect x="4" y="6" width="8" height="4" fill={B} />
      <rect x="7" y="7" width="2" height="2" fill="#FFF3C4" />
      <rect x="1" y="7" width="1" height="2" fill="#F7C7A4" />
      <rect x="2" y="7" width="1" height="2" fill="#E8828C" />
      <rect x="13" y="7" width="1" height="2" fill="#E8828C" />
      <rect x="14" y="7" width="1" height="2" fill="#F7C7A4" />
    </svg>
  )
}

export function Hd({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="hd">
      <div><Logo size={28} /><h3>{title}</h3></div>
      <p>{sub}</p>
    </div>
  )
}

export function Card({ title, sub, tone }: { title: string; sub?: ReactNode; tone?: 'y' }) {
  return (
    <div className={`c ${tone ?? ''}`}>
      <div className="t">{title}</div>
      {sub && <p className="s">{sub}</p>}
    </div>
  )
}

export function RowCard({ title, sub, chip }: { title: string; sub: string; chip: string }) {
  return (
    <div className="c">
      <div className="row">
        <div><div className="t">{title}</div><p className="s">{sub}</p></div>
        <span className="chip">{chip}</span>
      </div>
    </div>
  )
}

export const TAB_ICONS: Record<string, ReactNode> = {
  Sky: <><circle cx="12" cy="12" r="5" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></>,
  Night: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  Rain: <path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />,
  Together: <><circle cx="8" cy="12" r="4" /><circle cx="16" cy="12" r="4" /></>,
  Log: <><rect x="4" y="5" width="16" height="15" rx="3" /><path d="M8 3v4M16 3v4M4 10h16" /></>,
}

export function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key)
    return v ? (JSON.parse(v) as T) : fallback
  } catch {
    return fallback
  }
}
export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* private mode: fine, just not remembered */
  }
}
