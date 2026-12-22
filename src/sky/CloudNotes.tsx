// A fold-away "what's up there?" card. Closed until tapped.
const NOTES: Record<string, [string, string]> = {
  cirro: ['Cirro', 'Wispy ice streaks, very high up. Can make halos and sundogs.'],
  alto: ['Alto', 'Small soft patches at middle height, like a flock of sheep.'],
  cumulo: ['Cumulo', 'Puffy, flat-bottomed cotton balls. Usually fair weather.'],
  strato: ['Strato', 'A low, flat grey blanket. Calm and gentle.'],
  nimbo: ['Nimbo', 'A thick dark slab. Often brings steady rain.'],
  cumulonimbus: ['Cumulonimbus', 'A tall storm tower. Watch for thunder.'],
}

type Props = { types?: { type: string; share: number }[]; high: number; mid: number; low: number }

export default function CloudNotes({ types, high, mid, low }: Props) {
  // Satellite types when we have them; otherwise the forecast only tells us the height.
  const rows: [string, string, number][] = types
    ? types.filter((t) => t.share >= 5 && NOTES[t.type]).slice(0, 3).map((t) => [...NOTES[t.type], t.share])
    : ([['High cloud', 'Thin, icy and far up.', high], ['Middle cloud', 'Soft sheets and patches.', mid], ['Low cloud', 'Puffs and blankets close to the hills.', low]] as [string, string, number][]).filter((r) => r[2] >= 10)
  return (
    <details className="c" style={{ border: '3px dashed #B9A8DB' }}>
      <summary className="t" style={{ cursor: 'pointer' }}>☁ What’s up there?</summary>
      {rows.length === 0 && <p className="s">Hardly a cloud. Just open sky ✨</p>}
      {rows.map(([name, note, share]) => (
        <div key={name} style={{ marginTop: 10, padding: '8px 10px', borderRadius: 12, background: '#FBEBDD' }}>
          <div className="t">{name} <span className="chip">{Math.round(share)}%</span></div>
          <p className="s" style={{ margin: '4px 0 0' }}>{note}</p>
        </div>
      ))}
      {!types && <p className="s">From the forecast, so heights only.</p>}
    </details>
  )
}
