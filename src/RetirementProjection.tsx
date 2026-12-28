import { useMemo, useState } from 'react'
import { ages, duration, nominal, retirementAccessMonths } from './projection'
import type { Coast, Dollars, Projection } from './projection'
import { compareTimelines } from './retirementTimeline'
import type { Comparison } from './retirementTimeline'
import { BalanceTimeline } from './BalanceTimeline'
import type { SimulationControls } from './BalanceTimeline'
import type { EditorProps } from './Monthly'
import { owners, ownerNames } from './model'
import type { Owner } from './model'
import type { Cents } from './money'
import { pct, signed, usd } from './money'
import { cx, u } from './ui'
import { OwnerLabel } from './RetirementAccounts'
import s from './Retirement.module.css'

export type ScenarioProps = Pick<EditorProps, 'b' | 'plan'> & { coast: Coast }
export type ComparisonProps = ScenarioProps & { changed: boolean }
type SnapshotProps = ComparisonProps & { m: number; accounts: ReturnType<Coast['accessAt']> }

function AccountAccess({
  end,
  accounts,
  plan,
  b,
  changed,
  m,
  select,
}: SnapshotProps & { end: number; select: (month: number) => void }) {
  const [current, adjusted] = accounts
  const hasHsa = current.hsa > 0 || adjusted.hsa > 0
  const sameAge = plan.partners[0].age === plan.partners[1].age
  const row = (
    label: string,
    key: 'brokerage' | 'taxAdvantaged' | 'hsa' | 'unknown' | 'available' | 'reserved',
    note?: string,
  ) => (
    <tr>
      <td>
        {label}
        {note && <small>{note}</small>}
      </td>
      <td>{usd(current[key])}</td>
      {changed && <td>{usd(adjusted[key])}</td>}
    </tr>
  )
  return (
    <details className={u.rule}>
      <summary>Account access {nominal(m)}</summary>
      <section className={u.tight} aria-label="Account access">
        <div className={u.row}>
          {plan.partners.map((person, i) => {
            const month = retirementAccessMonths - person.age! * 12
            if (month <= 0 || month > end || (i && sameAge)) return null
            return (
              <button key={i} className={u.link} onClick={() => select(month)}>
                {sameAge ? 'Jump to 59½' : b.names[i] + ' at 59½'}
              </button>
            )
          })}
        </div>
        <div className={u.scroll}>
          <table className={s.access}>
            <thead>
              <tr>
                <th>Account</th>
                <th>Current</th>
                {changed && <th>Adjusted</th>}
              </tr>
            </thead>
            <tbody>
              {row('Brokerage', 'brokerage', 'Anytime')}
              {row('Tax-advantaged', 'taxAdvantaged', '401(k) / IRA · 59½+')}
              {hasHsa && row('HSA', 'hsa', 'Nonmedical · 65+')}
              {current.unknown > 0 && row('Unclassified', 'unknown')}
              {row('Available', 'available')}
              {row('Reserved', 'reserved')}
            </tbody>
          </table>
        </div>
        {current.unknown > 0 && (
          <small className={u.warn}>
            Choose an account type in Edit accounts to include unclassified balances in available or
            reserved funds.
          </small>
        )}
        <small>
          Estimates use the owner’s age or the younger partner’s age for joint accounts. Plan rules,
          exceptions and Roth holding periods can affect the usual{' '}
          <a href="https://www.irs.gov/taxtopics/tc558" target="_blank" rel="noreferrer">
            federal early withdrawal threshold
          </a>
          . {hasHsa && 'HSAs can cover qualified medical expenses earlier.'}
        </small>
      </section>
    </details>
  )
}

function ChartData({ timeline, changed }: { timeline: Comparison; changed: boolean }) {
  const [open, setOpen] = useState(false)
  const { path, dollars } = timeline
  const showDrawdown = path.at(-1)?.spending != null
  return (
    <details className={u.rule} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Monthly chart data{dollars === 'today' && ' · Today’s dollars'}</summary>
      {open && (
        <div className={cx(u.scroll, s.data)}>
          <table>
            <thead>
              <tr>
                <th>Month</th>
                {showDrawdown && <th>Spending</th>}
                <th>Current balance</th>
                {showDrawdown && <th>Withdrawn</th>}
                {changed && <th>Adjusted balance</th>}
                {changed && showDrawdown && <th>Adjusted withdrawal</th>}
              </tr>
            </thead>
            <tbody>
              {path.map((row) => (
                <tr key={row.m}>
                  <td>{row.m}</td>
                  {showDrawdown && <td>{usd(row.spending)}</td>}
                  <td>{usd(row.planned[0])}</td>
                  {showDrawdown && <td>{usd(row.withdrawn[0])}</td>}
                  {changed && <td>{usd(row.planned[1])}</td>}
                  {changed && showDrawdown && <td>{usd(row.withdrawn[1])}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  )
}

type OwnerAmounts = { amounts: Record<Owner, Cents>; total: Cents }

function OwnerComparison({
  b,
  label,
  current,
  adjusted,
}: Pick<ScenarioProps, 'b'> & {
  label: string
  current: OwnerAmounts
  adjusted: OwnerAmounts
}) {
  const names = ownerNames(b.names)
  const amount = ({ amounts, total }: OwnerAmounts, owner: Owner) => (
    <td>
      {usd(amounts[owner])} <small>{total ? pct(amounts[owner] / total) : '—'}</small>
    </td>
  )
  const delta = (change: number) => (
    <td className={change > 0 ? u.good : change < 0 ? s.decrease : u.muted}>{signed(change)}</td>
  )
  return (
    <div className={u.scroll}>
      <table className={cx(s.owners, s.compare)} aria-label={label}>
        <thead>
          <tr>
            <th>Owner</th>
            <th>Current</th>
            <th>Adjusted</th>
            <th>Change</th>
          </tr>
        </thead>
        <tbody>
          {owners.map((owner) => (
            <tr key={owner}>
              <td>
                <OwnerLabel owner={owner} name={names[owner]} />
              </td>
              {amount(current, owner)}
              {amount(adjusted, owner)}
              {delta(adjusted.amounts[owner] - current.amounts[owner])}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>Total</td>
            <td>{usd(current.total)}</td>
            <td>{usd(adjusted.total)}</td>
            {delta(adjusted.total - current.total)}
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

export function MonthlyComparison({ b, coast }: ScenarioProps) {
  const [current, adjusted] = coast.scenarios
  return (
    <section className={cx(u.panel, u.tight, s.monthly)} aria-live="polite">
      <h2>Monthly contributions by owner</h2>
      <OwnerComparison
        b={b}
        label="Monthly contributions by owner"
        current={{ amounts: current.monthlyByOwner, total: current.monthly }}
        adjusted={{ amounts: adjusted.monthlyByOwner, total: adjusted.monthly }}
      />
      <small>Each share includes employer contributions and follows the receiving account.</small>
    </section>
  )
}

function OwnerProjection({
  coast,
  b,
  m,
  changed,
  accounts,
  retired,
}: SnapshotProps & { retired: boolean }) {
  const [balances, setBalances] = useState(retired)
  const names = ownerNames(b.names)
  const [value, adjusted] = accounts
  const metric = (account: typeof value) =>
    balances
      ? { amounts: account.balances, total: account.total }
      : { amounts: account.deposits, total: account.contributed }
  return (
    <section className={cx(u.rule, u.tight)} aria-label="Projected contributions by owner">
      <div className={u.spread}>
        <h3>
          {changed ? 'Projection by owner' : retired ? 'Balances by owner' : 'Contributions by owner'}
        </h3>
        {changed && (
          <div className={s.dates}>
            <button aria-pressed={!balances} onClick={() => setBalances(false)}>
              New deposits
            </button>
            <button aria-pressed={balances} onClick={() => setBalances(true)}>
              Balances
            </button>
          </div>
        )}
      </div>
      {changed ? (
        <OwnerComparison
          b={b}
          label={balances ? 'Projected balances by owner' : 'Projected deposits by owner'}
          current={metric(value)}
          adjusted={metric(adjusted)}
        />
      ) : (
        <div className={u.scroll}>
          <table className={s.owners}>
            <thead>
              <tr>
                <th>Owner</th>
                <th>Balance</th>
                <th>New deposits</th>
                <th>Share</th>
              </tr>
            </thead>
            <tbody>
              {owners.map((owner) => (
                <tr key={owner}>
                  <td>
                    <OwnerLabel owner={owner} name={names[owner]} />
                  </td>
                  <td>{usd(value.balances[owner])}</td>
                  <td>{usd(value.deposits[owner])}</td>
                  <td>{value.contributed ? pct(value.deposits[owner] / value.contributed) : '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td>{usd(value.total)}</td>
                <td>{usd(value.contributed)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <small>
        {(!changed || !balances) &&
          'Shares use new deposits ' +
            (m === coast.path.length - 1 && !changed
              ? 'through retirement. '
              : 'through the selected month. ')}
        {(!changed || balances) &&
          (retired
            ? 'Balances reflect growth and withdrawals.'
            : 'Balances include existing investments and growth.')}
      </small>
    </section>
  )
}

export function RetirementProjection(
  props: ComparisonProps & { result: Projection; baseline: Coast; controls: SimulationControls },
) {
  const { result, coast, changed, plan, baseline, controls } = props
  const { future, today, horizon } = result
  const [years, setYears] = useState(30)
  const [dollars, setDollars] = useState<Dollars>('future')
  const timeline = useMemo(() => {
    try {
      return compareTimelines(baseline, coast, years, dollars)
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      try {
        return compareTimelines(baseline, coast, 0, dollars)
      } catch (shorterError) {
        if (!(shorterError instanceof RangeError)) throw shorterError
        return null
      }
    }
  }, [baseline, coast, years, dollars])
  const [selected, setSelected] = useState<number | null>(null)
  if (!timeline)
    return (
      <div className={u.warn}>
        {dollars === 'today' ? (
          <>
            Amounts in today’s dollars exceed the supported range.{' '}
            <button onClick={() => setDollars('future')}>Show future dollars</button>
          </>
        ) : (
          <>
            The adjusted dates exceed the supported range.{' '}
            <button onClick={controls.reset}>Reset simulation</button>
          </>
        )}
      </div>
    )
  const { path, end, currentGoal } = timeline
  const m = Math.min(end, selected ?? horizon)
  const retired = m > Math.min(currentGoal, horizon)
  const select = (n: number) => setSelected(n === horizon ? null : n)
  const current = path[currentGoal].planned[0]
  const amount = path[horizon].planned[1]
  const target = dollars === 'today' ? today : future
  const gap = amount - target
  const funded = future ? coast.scenarios[1].atRetirement / future : 1
  let accounts
  try {
    accounts = timeline.accessAt(m)
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
  }
  return (
    <section className={cx(u.panel, u.stack, s.projection)} aria-label="Retirement projection">
      <BalanceTimeline
        {...props}
        controls={{
          ...controls,
          reset: () => {
            controls.reset()
            setSelected(null)
            setYears(30)
            setDollars('future')
          },
        }}
        timeline={timeline}
        setDollars={setDollars}
        m={m}
        select={select}
        years={years}
        setYears={(n) => {
          setYears(n)
          select(horizon)
        }}
      />
      {end < currentGoal + years * 12 && (
        <small className={u.warn}>
          Drawdown exceeds the supported range. Try fewer years or lower rates.
        </small>
      )}
      <div className={cx(u.spread, u.rule)}>
        <h3>Retirement target{dollars === 'today' && ' · Today’s dollars'}</h3>
        <small>
          {horizon ? 'In ' + duration(horizon) : 'Today'} · {ages(plan, horizon, props.b.names)}
        </small>
      </div>
      <div className={u.tight} aria-live="polite">
        <div className={u.spread}>
          <div>
            <span className={u.muted}>{changed ? 'Adjusted balance' : 'Projected balance'}</span>
            <div className={u.value}>{usd(amount)}</div>
          </div>
          <strong className={gap < 0 ? u.bad : u.good}>
            {usd(Math.abs(gap))} {gap < 0 ? 'gap' : 'surplus'}
          </strong>
        </div>
        {changed && (
          <div>
            {horizon === currentGoal
              ? signed(amount - current) + ' vs. '
              : 'Current plan at retirement ' + nominal(currentGoal) + ' · '}
            <strong>{usd(current)}</strong>
            {horizon === currentGoal && ' in the current plan'}
          </div>
        )}
        <div className={s.track}>
          <div
            style={{
              width: Math.min(100, 100 * funded) + '%',
              background: gap < 0 ? 'var(--caution)' : 'var(--mint)',
            }}
          />
        </div>
        <div className={u.spread}>
          <span>
            Target <strong>{usd(target)}</strong>
          </span>
          {future > 0 && <strong>{pct(funded)} funded</strong>}
        </div>
        <div className={u.spread}>
          <small>
            {dollars === 'today' ? usd(future) + ' in future dollars' : usd(today) + ' today'} ·{' '}
            {usd(plan.retirement.spendCents)}/month{dollars === 'today' && ' today'} at a{' '}
            {plan.retirement.withdrawal}% withdrawal rate
          </small>
          <a className={u.link} href="#independent-retirement">
            Retirement by partner ↓
          </a>
        </div>
      </div>
      {accounts ? (
        <>
          <OwnerProjection
            key={changed + '-' + retired}
            {...props}
            m={m}
            accounts={accounts}
            retired={retired}
          />
          <AccountAccess {...props} end={end} m={m} select={select} accounts={accounts} />
        </>
      ) : (
        <p className={u.warn}>Account totals exceed the supported range for this month.</p>
      )}
      <ChartData timeline={timeline} changed={changed} />
      <small>
        Before taxes, assuming fixed monthly deposits, {plan.retirement.growth}% annual growth on new
        savings and {plan.retirement.inflation}% inflation. Working income covers expenses until both
        retire.
      </small>
    </section>
  )
}
