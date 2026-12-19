import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ChartNoAxesCombined,
  ChevronDown,
  Database,
  FlaskConical,
  LayoutDashboard,
  ListChecks,
  Plus,
  Settings,
  ShieldCheck,
  Upload,
  Wallet,
} from 'lucide-react'
import './tokens.css'
import { useWorkspace } from './useWorkspace'
import { budget } from './budget'
import { createPlan } from './model'
import type { Plan, Expense } from './model'
import { usd } from './money'
import { Avatar, cx, Modal, Status, u } from './ui'
import type { Page } from './ui'
import { Data, DataModal } from './Data'
import type { Action } from './Data'
import { Overview } from './Overview'
import { Monthly, EditRow } from './Monthly'
import { Household, Income } from './Income'
import { Retirement } from './Retirement'
import s from './App.module.css'

const pages = [
  ['Overview', LayoutDashboard],
  ['Monthly plan', ListChecks],
  ['Income', Wallet],
  ['Retirement', ChartNoAxesCombined],
] as const
function App() {
  const w = useWorkspace()
  const [page, setPage] = useState<Page>('Overview')
  const [action, show] = useState<Action | null>(null)
  const [item, edit] = useState<Expense | null>(null)
  const [error, setError] = useState('')
  const [pendingIncome, setPendingIncome] = useState(false)
  const [destination, setDestination] = useState<Page | null>(null)
  const unsaved = pendingIncome || w.status === 'Unsaved changes' || w.status === 'Saving'
  useEffect(() => {
    if (!unsaved) return
    function guard(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [unsaved])
  if (w.status === 'Recovery')
    return (
      <div className={cx(u.panel, u.stack, s.recovery)}>
        <h1>Plan recovery</h1>
        <p>
          This saved plan is damaged or uses a different version. Your original data is still here.
          Download an unencrypted copy for recovery before clearing any site data.
        </p>
        <button className={u.button} onClick={w.recover}>
          Download original data
        </button>
      </div>
    )
  const plan = w.plan
  if (!plan) return <div className={s.recovery}>Opening Tandem…</div>
  const b = budget(plan)
  const navigate = (to: Page) => {
    setPendingIncome(false)
    setDestination(null)
    setPage(to)
    setError('')
    window.scrollTo(0, 0)
  }
  const go = (to: Page) => {
    if (pendingIncome) {
      if (to !== 'Income') setDestination(to)
      return
    }
    navigate(to)
  }
  const home = () => go('Overview')
  const update = (next: Plan) => {
    try {
      budget(next)
      w.update(next)
      setError('')
    } catch {
      setError('Amount outside supported range. Reduce the amount and try again.')
    }
  }
  const props = { plan, b, update, go }
  const data = { w, show, home }
  const begin = () => {
    setPendingIncome(false)
    if (w.source) {
      w.resume()
      navigate('Overview')
    } else {
      w.replace(createPlan())
      navigate('Household')
    }
  }
  return (
    <>
      <header className={s.header}>
        <div className={s.top}>
          <button className={s.brand} onClick={home}>
            <img src="/mark.svg" alt="" />
            Tandem
          </button>
          <nav className={s.nav} aria-label="Main">
            {pages.map(([label, Icon]) => (
              <button
                key={label}
                aria-current={page === label ? 'page' : undefined}
                onClick={() => go(label)}
              >
                <Icon size={18} />
                {label}
              </button>
            ))}
          </nav>
          <div className={s.tools}>
            <button
              className={s.settings}
              title="Data & privacy"
              aria-label="Data & privacy"
              aria-current={page === 'Data & privacy' ? 'page' : undefined}
              onClick={() => go('Data & privacy')}
            >
              <Settings size={21} />
            </button>
            <button
              className={s.people}
              title="Household settings"
              aria-label="Household settings"
              onClick={() => go('Household')}
            >
              {b.names.map((name, i) => (
                <Avatar key={i} i={i} name={name} />
              ))}
              <ChevronDown size={15} />
            </button>
          </div>
        </div>
      </header>
      <main className={cx(s.wrap, u.stack)}>
        <div className={s.intro}>
          <div className={s.title}>
            <h1>{page === 'Overview' ? 'Monthly overview' : page}</h1>
            {(page === 'Overview' || page === 'Monthly plan') && <Status b={b} />}
          </div>
          <div className={s.controls}>
            {pendingIncome ? (
              <button
                className={u.button}
                onClick={() => document.getElementById('impact')?.scrollIntoView({ block: 'center' })}
              >
                {w.example ? 'Example · ' : ''}Review income changes
              </button>
            ) : w.example ? (
              <>
                <button className={s.state} title="Explore an example" onClick={() => show('example')}>
                  <FlaskConical size={16} />
                  Example<span>plan</span>
                  <ChevronDown size={14} />
                </button>
                {!w.source && page === 'Overview' && (
                  <button className={u.button} onClick={() => show('restore')}>
                    <Upload size={16} /> Restore backup
                  </button>
                )}
                <button className={u.primary} onClick={begin}>
                  {w.source ? (
                    'Return to my plan'
                  ) : (
                    <>
                      <Plus size={17} /> Start blank
                    </>
                  )}
                </button>
              </>
            ) : (
              <button className={s.state} onClick={() => go('Data & privacy')}>
                <ShieldCheck size={16} />
                {w.status}
              </button>
            )}
          </div>
        </div>
        {w.status === 'Temporary mode' && (
          <div className={u.warn}>
            Temporary mode. Browser storage is unavailable. Download a backup before leaving.
          </div>
        )}
        {['Unsaved changes', 'Conflict'].includes(w.status) && (
          <div className={cx(u.warn, u.spread)} role="alert">
            {w.status === 'Conflict' ? (
              <>
                Another tab changed this plan. Your edits are still in memory.{' '}
                <button onClick={() => location.reload()}>Reload current plan</button>
              </>
            ) : (
              <>
                Couldn’t save. <button onClick={w.retry}>Retry save</button>
              </>
            )}
            <button onClick={() => show('export')}>Export draft</button>
          </div>
        )}
        {error && (
          <div role="alert" className={u.warn}>
            {error}
          </div>
        )}
        {b.status === 'Shortfall' && page !== 'Income' && (
          <div className={cx(u.warn, u.spread)}>
            {b.slosh.map(
              (v, i) =>
                v < 0 && (
                  <span key={i}>
                    {b.names[i]} is short {usd(-v)} per month.
                  </span>
                ),
            )}
            <button onClick={() => go('Monthly plan')}>Review assigned costs</button>
          </div>
        )}
        {b.status === 'Incomplete' && page !== 'Household' && page !== 'Income' && (
          <div className={u.warn}>{b.errors.join(' ')}</div>
        )}
        {page === 'Overview' && <Overview {...props} edit={edit} />}
        {page === 'Monthly plan' && <Monthly {...props} edit={edit} />}
        {page === 'Household' && <Household {...props} />}
        {page === 'Income' && (
          <Income
            key={String(w.example)}
            {...props}
            editing={() => setPendingIncome(true)}
            applied={navigate}
          />
        )}
        {page === 'Retirement' && <Retirement {...props} />}
        {page === 'Data & privacy' && <Data {...data} />}
        <footer className={s.foot}>
          <button onClick={() => go('Data & privacy')}>
            <Database size={14} /> Data & privacy
          </button>
          <span>2026 · California W-2 planning estimates</span>
        </footer>
      </main>
      {destination && (
        <Modal title="Leave this income preview?" close={() => setDestination(null)}>
          <p>
            Your changes haven’t been applied. Stay here to review their monthly impact, or discard them
            and go to {destination}.
          </p>
          <div className={u.actions}>
            <button className={u.button} onClick={() => setDestination(null)}>
              Keep editing
            </button>
            <button className={u.danger} onClick={() => navigate(destination)}>
              Discard changes
            </button>
          </div>
        </Modal>
      )}
      {item && <EditRow {...props} item={item} close={() => edit(null)} />}
      {action && <DataModal {...data} action={action} />}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  void navigator.serviceWorker.register('/sw.js').catch(() => {})
