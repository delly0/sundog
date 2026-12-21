import { useState } from 'react'
import PixelSky from '../sky/PixelSky'
import { PLACES } from '../places'
import { Logo, load, save } from '../ui'

const NUDGES = ['Rain soon', 'Look up', 'Clear tonight', 'Satellite passes']
const DEFAULT_ON = ['Rain soon', 'Look up', 'Clear tonight']

// A fixed night sky with a waxing moon, just for this screen.
const NIGHT = { sunAlt: -30, sunAz: 300, high: 5, mid: 0, low: 0, rainChance: 0, sundog: false, moon: { alt: 38, az: 335, elong: 70 } }

export default function FirstRun({ onStart }: { onStart: () => void }) {
  const [on, setOn] = useState<string[]>(() => load('sundog.nudges', DEFAULT_ON))
  const toggle = (n: string) => {
    const next = on.includes(n) ? on.filter((x) => x !== n) : [...on, n]
    setOn(next)
    save('sundog.nudges', next)
  }
  return (
    <>
      <div style={{ padding: '32px 28px 0', textAlign: 'center' }}>
        <Logo size={72} />
        <h1 style={{ margin: '14px 0 4px', font: "700 30px 'Pixelify Sans', monospace" }}>Sundog</h1>
      </div>
      <div className="m20" style={{ margin: '14px 20px' }}><PixelSky sky={NIGHT} /></div>
      <div className="c">
        <div className="t">Your two places</div>
        {PLACES.map((p) => (
          <div className="row" style={{ minHeight: 48 }} key={p.id}>
            <div><b>{p.name}</b><p className="s" style={{ margin: 0 }}>{p.bortle <= 4 ? 'Dark country sky' : 'City sky'}</p></div>
            <span className="chip">Darkness {p.bortle}</span>
          </div>
        ))}
      </div>
      <div className="c">
        <div className="row">
          <div><div className="t">Pair with your partner</div><p className="s">Share a code to see each other’s sky</p></div>
          <span className="chip" style={{ background: 'var(--butter)' }}>Coming soon</span>
        </div>
      </div>
      <div className="m20" style={{ marginBottom: 12 }}>
        <div style={{ font: '700 13px Nunito', marginBottom: 6 }}>Nudge me about</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {NUDGES.map((n) => (
            <button key={n} className="tg" aria-pressed={on.includes(n)} onClick={() => toggle(n)}>{n}</button>
          ))}
        </div>
      </div>
      <p className="s m20" style={{ marginBottom: 12 }}>Location is used only while the app is open and never leaves your phone.</p>
      <div className="m20" style={{ display: 'flex' }}>
        <button className="big" onClick={onStart}>Start looking up</button>
      </div>
    </>
  )
}
