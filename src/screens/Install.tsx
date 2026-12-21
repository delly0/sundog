import { Card, Hd } from '../ui'

export default function Install({ onDone, onLater }: { onDone: () => void; onLater: () => void }) {
  return (
    <>
      <Hd title="One quick step" sub="iPhone only allows alerts for sites on your Home Screen" />
      <div className="c">
        <div className="step"><i>1</i><div><b>Tap Share</b><p className="s" style={{ margin: 0 }}>The square with an arrow, in Safari’s toolbar</p></div></div>
        <div className="step"><i>2</i><div><b>Add to Home Screen</b><p className="s" style={{ margin: 0 }}>Keep the name Sundog</p></div></div>
        <div className="step"><i>3</i><div><b>Open Sundog from there</b><p className="s" style={{ margin: 0 }}>Then tap Allow when it asks about alerts</p></div></div>
      </div>
      <Card title="Why this step?" sub="Apple only lets Home Screen sites send alerts, and the alert needs your tap inside the app. Android just shows an Install button." />
      <Card title="No widgets, by design" sub="Sundog sends well-timed alerts instead. Quiet hours and per-place alerts are in Settings." />
      <div className="m20" style={{ display: 'flex', gap: 8 }}>
        <button className="big y" onClick={onLater}>Show me again later</button>
        <button className="big" onClick={onDone}>I’ve added it</button>
      </div>
    </>
  )
}
