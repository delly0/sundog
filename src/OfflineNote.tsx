import { useSyncExternalStore } from 'react'

const watch = (changed: () => void) => {
  addEventListener('online', changed)
  addEventListener('offline', changed)
  return () => {
    removeEventListener('online', changed)
    removeEventListener('offline', changed)
  }
}

export default function OfflineNote() {
  const online = useSyncExternalStore(watch, () => navigator.onLine)
  return online ? null : <p className="s m20" role="status">You’re offline ☁ Showing what was saved. Live parts will catch up.</p>
}
