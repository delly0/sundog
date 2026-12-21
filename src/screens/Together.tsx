import { useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { anyApi } from 'convex/server'
import { Card, Hd, load, save } from '../ui'

const api = anyApi.together
const when = (t: number) => new Date(t).toLocaleString('en-AU', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Australia/Brisbane' })

function myId() {
  let id = load<string>('sundog.me', '')
  if (!id) save('sundog.me', (id = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')))
  return id
}

function TogetherView() {
  const [me] = useState(myId)
  const s = useQuery(api.state, { me })
  const create = useMutation(api.create)
  const join = useMutation(api.join)
  const ping = useMutation(api.ping)
  const rate = useMutation(api.rate)
  const [code, setCode] = useState('')
  const [bad, setBad] = useState(false)

  if (s === undefined) return <><Hd title="Together" sub="Two places, one sky" /><Card title="Loading…" /></>
  return (
    <>
      <Hd title="Together" sub="Two places, one sky" />
      {!s?.paired ? (
        <>
          <div className="c y">
            <div className="t">{s ? `Your code: ${s.code}` : 'Pair your two phones'}</div>
            <p className="s">{s ? 'Enter it on the other phone.' : 'One of you makes a code, the other types it in.'}</p>
            {!s && <button className="tg" onClick={() => create({ me })}>Make a code</button>}
          </div>
          <div className="c">
            <div className="t">Have a code?</div>
            <div className="row">
              <input aria-label="Pairing code" value={code} maxLength={6} autoCapitalize="characters" onChange={(e) => { setCode(e.target.value); setBad(false) }} style={{ width: 120, font: 'inherit', padding: 6 }} />
              <button className="tg" onClick={async () => setBad(!(await join({ me, code })))}>Join</button>
            </div>
            {bad && <p className="s" role="alert">That code didn’t work. Check it and try again.</p>}
          </div>
        </>
      ) : (
        <>
          <div className="c y">
            <div className="t">Look up!</div>
            <p className="s">Leaves a note on their Together page. No phone notification yet.</p>
            <button className="tg" onClick={() => ping({ me })}>Send</button>
          </div>
          {s.pings.map((p: { id: string; at: number; mine: boolean }) => <Card key={p.id} title={p.mine ? 'You said look up' : 'They said look up'} sub={when(p.at)} />)}
          <div className="c">
            <div className="t">Rate the sunset</div>
            <div className="row">{[1, 2, 3, 4, 5].map((n) => <button key={n} className="pill" onClick={() => rate({ me, value: n })}>{n}</button>)}</div>
            {s.ratings.map((r: { id: string; at: number; mine: boolean; value: number }) => <p key={r.id} className="s">{r.mine ? 'You' : 'Them'}: {r.value}/5, {when(r.at)}</p>)}
          </div>
        </>
      )}
    </>
  )
}

export default function Together() {
  if (!import.meta.env.VITE_CONVEX_URL) return <Hd title="Together" sub="Pairing needs Convex. Run npx convex dev, then reload." />
  return <TogetherView />
}
