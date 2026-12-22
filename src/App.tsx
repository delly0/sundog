import OfflineNote from './OfflineNote'
import { useState } from 'react'
import ErrorBoundary from './ErrorBoundary'
import FirstRun from './screens/FirstRun'
import Install from './screens/Install'
import Night from './screens/Night'
import Rain from './screens/Rain'
import Log from './screens/Log'
import Sky from './screens/Sky'
import Together from './screens/Together'
import { Hd, TAB_ICONS, load, save } from './ui'

const TABS = ['Sky', 'Night', 'Rain', 'Together', 'Log'] as const
type Tab = (typeof TABS)[number]
type Stage = 'first' | 'install' | 'done'

const LATER: Record<Exclude<Tab, 'Sky' | 'Night' | 'Rain' | 'Together'>, string> = {
  Log: 'A pixel calendar of the year in sky. Build step 8.',
}

export default function App() {
  const [stage, setStage] = useState<Stage>(() => load<Stage>('sundog.stage', 'first'))
  const [tab, setTab] = useState<Tab>('Sky')
  const go = (s: Stage) => {
    setStage(s)
    save('sundog.stage', s)
    window.scrollTo(0, 0)
  }

  if (stage !== 'done') {
    return (
      <div className="app">
        <main className="screen">
          {stage === 'first' ? <FirstRun onStart={() => go('install')} /> : <Install onDone={() => go('done')} onLater={() => go('done')} />}
        </main>
      </div>
    )
  }
  return (
    <div className="app">
      <main className="screen">
        <OfflineNote />
        {tab === 'Sky' ? (
          <ErrorBoundary fallback={<Hd title="Sundog" sub="Something went wrong drawing the sky. Try reloading." />}>
            <Sky />
          </ErrorBoundary>
        ) : tab === 'Night' ? (
          <ErrorBoundary fallback={<Hd title="Night sky" sub="Something went wrong drawing the night. Try reloading." />}>
            <Night />
          </ErrorBoundary>
        ) : tab === 'Rain' ? (
          <ErrorBoundary fallback={<Hd title="Rain" sub="Something went wrong drawing the rain. Try reloading." />}>
            <Rain />
          </ErrorBoundary>
        ) : tab === 'Log' ? (
          <ErrorBoundary fallback={<Hd title="Sky log" sub="Couldn’t load the log. Try reloading." />}>
            <Log />
          </ErrorBoundary>
        ) : tab === 'Together' ? (
          <ErrorBoundary fallback={<Hd title="Together" sub="Something went wrong. Try reloading." />}>
            <Together />
          </ErrorBoundary>
        ) : (
          <Hd title={tab} sub={LATER[tab]} />
        )}
      </main>
      <nav aria-label="Main">
        {TABS.map((t) => (
          <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => setTab(t)}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">{TAB_ICONS[t]}</svg>
            {t}
          </button>
        ))}
      </nav>
    </div>
  )
}
