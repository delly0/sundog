import { useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { anyApi } from 'convex/server'
import { load, save } from './ui'

const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

export default function PushButton({ me }: { me: string }) {
  const key = useQuery(anyApi.pushData.publicKey, {}) as string | null | undefined
  const subscribe = useMutation(anyApi.pushData.subscribe)
  const [quiet, setQuiet] = useState(() => load('sundog.quiet', true))
  const [note, setNote] = useState('')
  const turnOn = async (q: boolean) => {
    if (!('PushManager' in window)) return setNote('On iPhone, add Sundog to your Home Screen and open it from there first.')
    if (!key) return setNote('Notifications aren’t set up on the server yet.')
    try {
      if ((await Notification.requestPermission()) !== 'granted') return setNote('Notifications are blocked in your settings.')
      const reg = await navigator.serviceWorker.getRegistration()
      if (!reg) return setNote('Notifications only work on the built or live site.')
      await (await reg.pushManager.getSubscription())?.unsubscribe(); const sub = (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) })).toJSON()
      await subscribe({ member: me, endpoint: sub.endpoint, keys: sub.keys, quiet: q })
      setNote('Notifications are on for this phone.')
    } catch {
      setNote('Couldn’t turn on notifications. Try again.')
    }
  }
  return (
    <div className="c">
      <div className="row">
        <div className="t">Look up buzzes</div>
        <button className="tg" onClick={() => turnOn(quiet)}>Turn on</button>
      </div>
      <label className="s">
        <input type="checkbox" checked={quiet} onChange={(e) => { const q = e.target.checked; setQuiet(q); save('sundog.quiet', q); if (window.Notification?.permission === 'granted') turnOn(q) }} /> Quiet 10 pm to 7 am
      </label>
      {note && <p className="s" role="status">{note}</p>}
    </div>
  )
}
