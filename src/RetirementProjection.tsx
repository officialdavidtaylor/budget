import { useMemo, useState } from 'react'
import { ages, duration, nominal, retirementAccessMonths } from './projection'
import type { Coast, Projection, TimelineMonth } from './projection'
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

const axisAmount = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
})

function Timeline({
  coast,
  plan,
  b,
  changed,
  path,
  years,
  setYears,
  m,
  select,
}: ComparisonProps & {
  path: TimelineMonth[]
  years: number
  setYears: (years: number) => void
  m: number
  select: (month: number) => void
}) {
  const { last } = coast
  const H = coast.path.length - 1
  const end = path.length - 1
  const first = path[H + 1]?.drawdown
  const payment = path[m].drawdown
  const endAges = plan.partners.map((v) => v.stop ?? v.retire)
  const highest = Math.max(100, ...path.flatMap((v) => v.planned))
  const scale = 10 ** Math.floor(Math.log10(highest / 2))
  const peak = Math.ceil(highest / scale) * scale
  const x = (month: number) => 12 + (976 * month) / (end || 1)
  const y = (value: number) => 230 - (210 * value) / peak
  const labels = changed ? ['Current', 'Adjusted'] : ['Current']
  const colors = ['var(--a)', 'var(--b)']
  const values = (amounts: Cents[]) => (
    <span className={u.row}>
      {labels.map((label, i) => (
        <strong key={label} style={{ color: colors[i] }}>
          {changed && label + ' '}
          {usd(amounts[i])}
        </strong>
      ))}
    </span>
  )
  const date = (month: number) => {
    if (month === H) return 'At retirement · ' + ages(plan, H, b.names)
    const when =
      month > H
        ? duration(month - H) + ' into retirement'
        : month === 0
          ? 'Today'
          : duration(month) + ' from now'
    return when + ' · ' + ages(plan, month, b.names)
  }
  const jump = (month: number, label: string) => (
    <button aria-pressed={m === month} onClick={() => select(month)}>
      {label}
    </button>
  )
  return (
    <div className={u.tight}>
      <div className={u.spread}>
        <h3>Balance over time</h3>
        <label className={s.period}>
          Drawdown
          <select
            aria-label="Years of drawdown"
            value={years}
            onChange={(e) => setYears(+e.target.value)}
          >
            <option value={0}>Off</option>
            {[10, 20, 30, 40, 50].map((n) => (
              <option key={n} value={n}>
                {n} years
              </option>
            ))}
          </select>
        </label>
      </div>
      {changed && (
        <span className={cx(u.row, s.legend)}>
          {labels.map((label, i) => (
            <small key={label} style={{ color: colors[i] }}>
              {label}
            </small>
          ))}
        </span>
      )}
      <div className={s.timeline}>
        <div className={s.axis} aria-hidden>
          {[1, 0.5, 0].map((part) => (
            <small key={part}>{axisAmount.format((peak * part) / 100)}</small>
          ))}
        </div>
        <svg
          className={s.plot}
          viewBox="0 0 1000 240"
          role="img"
          aria-label={
            'Projected portfolio balances by month' +
            (first ? ', including ' + years + ' years of drawdown after retirement' : '')
          }
          preserveAspectRatio="none"
        >
          {first && (
            <rect
              x={x(H)}
              y="6"
              width={x(end) - x(H)}
              height="224"
              fill="var(--swatch3)"
              opacity=".08"
            />
          )}
          {[20, 72.5, 125, 177.5, 230].map((v) => (
            <path key={v} d={'M12 ' + v + 'H988'} stroke="var(--line)" />
          ))}
          {labels.map((label, i) => {
            const points = path.map((row) => x(row.m) + ',' + y(row.planned[i])).join(' ')
            return (
              <g key={label}>
                {i === labels.length - 1 && (
                  <polygon
                    points={'12,230 ' + points + ' ' + x(end) + ',230'}
                    fill={colors[i]}
                    opacity=".07"
                  />
                )}
                <polyline
                  points={points}
                  fill="none"
                  stroke={colors[i]}
                  strokeWidth="2.5"
                  vectorEffect="non-scaling-stroke"
                  strokeDasharray={changed && !i ? '6 4' : undefined}
                />
              </g>
            )
          })}
          {first && (
            <path
              d={'M' + x(H) + ' 230V6H988'}
              stroke="var(--swatch3)"
              fill="none"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {(!first || m !== H) && (
            <path
              d={'M' + x(m) + ' 6V230'}
              stroke="var(--secondary)"
              strokeWidth="2"
              strokeDasharray="6 5"
            />
          )}
          {labels.map((label, i) => (
            <ellipse
              key={label}
              cx={x(m)}
              cy={y(path[m].planned[i])}
              rx="9"
              ry="6"
              fill={colors[i]}
              stroke="var(--panel)"
              strokeWidth="2"
            />
          ))}
        </svg>
        <input
          type="range"
          aria-label="Projection month"
          aria-valuetext={
            payment
              ? date(m) +
                ', ' +
                labels
                  .map(
                    (label, i) =>
                      label +
                      ' balance ' +
                      usd(path[m].planned[i]) +
                      ', withdrawn ' +
                      usd(payment.withdrawn[i]),
                  )
                  .join(', ')
              : nominal(m) + ', ' + ages(plan, m, b.names)
          }
          min={0}
          max={end}
          value={m}
          onChange={(e) => select(+e.target.value)}
        />
      </div>
      <div>
        <div className={cx(s.dates, s.jumps)} role="group" aria-label="Jump to month">
          {H > 0 && jump(0, 'Today')}
          {last > 0 && last < H && jump(last, 'Deposits end')}
          {jump(H, 'Retirement')}
          {first && jump(end, '+' + years + 'y')}
        </div>
        <div className={s.readout}>
          <div className={u.spread}>
            <span>{date(m)}</span>
            {values(path[m].planned)}
          </div>
          {m === H && first && (
            <div className={u.spread}>
              <span>{date(end)}</span>
              {values(path[end].planned)}
            </div>
          )}
          {payment && (
            <div className={u.spread}>
              {payment.withdrawn.every((v) => v === payment.spending) ? (
                <small>Withdrew {usd(payment.spending)} this month.</small>
              ) : (
                <>
                  <small>Withdrawn this month · {usd(payment.spending)} needed</small>
                  {values(payment.withdrawn)}
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {years > 0 && !first && (
        <small className={u.warn}>
          Drawdown exceeds the supported range. Try fewer years or lower rates.
        </small>
      )}
      {labels.map((label, i) => {
        const gap = path.find(({ drawdown: d }) => d && d.withdrawn[i] < d.spending)
        if (!gap) return null
        return (
          <small key={label} className={u.warn}>
            {changed && label + ' · '}
            {gap.planned[i] === 0 ? 'Savings run out' : 'Available funds first fall short'}{' '}
            {gap.m === H + 1 ? 'at retirement' : duration(gap.m - 1 - H) + ' into retirement'} (
            {ages(plan, gap.m - 1, b.names)}). <button onClick={() => select(gap.m)}>See month</button>
          </small>
        )
      })}
      <small>
        {endAges[0] === endAges[1]
          ? 'You each contribute until age ' + endAges[0]
          : endAges.map((age, i) => b.names[i] + ' contributes until age ' + age).join('. ')}
        . This includes each person’s share of joint deposits.
      </small>
      {first && (
        <small>
          Spending starts at {usd(first.spending)} a month when you both retire and adjusts for
          inflation. Each month, withdrawals come proportionally from available accounts.{' '}
          {plan.retirement.postRetirementGrowth == null
            ? 'Remaining balances keep their existing returns.'
            : 'All remaining balances earn ' + plan.retirement.postRetirementGrowth + '% annually.'}
        </small>
      )}
    </div>
  )
}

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

function ChartData({ path, changed }: { path: TimelineMonth[]; changed: boolean }) {
  const [open, setOpen] = useState(false)
  const showDrawdown = !!path.at(-1)?.drawdown
  return (
    <details className={u.rule} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Monthly chart data</summary>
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
                  {showDrawdown && <td>{usd(row.drawdown?.spending)}</td>}
                  <td>{usd(row.planned[0])}</td>
                  {showDrawdown && <td>{usd(row.drawdown?.withdrawn[0])}</td>}
                  {changed && <td>{usd(row.planned[1])}</td>}
                  {changed && showDrawdown && <td>{usd(row.drawdown?.withdrawn[1])}</td>}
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

function OwnerProjection({ coast, b, m, changed, accounts }: SnapshotProps) {
  const retired = m >= coast.path.length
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
            (m >= coast.path.length - 1 ? 'through retirement. ' : 'through the selected month. ')}
        {(!changed || balances) &&
          (retired
            ? 'Balances reflect growth and withdrawals.'
            : 'Balances include existing investments and growth.')}
      </small>
    </section>
  )
}

export function RetirementProjection(props: ComparisonProps & { result: Projection }) {
  const { result, coast, changed, plan } = props
  const { future, today, horizon } = result
  const [years, setYears] = useState(30)
  const path = useMemo<TimelineMonth[]>(() => {
    try {
      return coast.timeline(years)
    } catch (error) {
      if (!(error instanceof RangeError)) throw error
      return coast.path
    }
  }, [coast, years])
  const [selected, setSelected] = useState<number | null>(null)
  const end = path.length - 1
  const m = Math.min(end, selected ?? horizon)
  const select = (n: number) => setSelected(n === horizon ? null : n)
  const [current, adjusted] = coast.scenarios
  const amount = adjusted.atRetirement
  const gap = amount - future
  let accounts
  try {
    accounts = path[m].drawdown?.accounts ?? coast.accessAt(m)
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
  }
  return (
    <section className={cx(u.panel, u.stack, s.projection)} aria-label="Retirement projection">
      <div className={u.spread}>
        <h2>Retirement projection</h2>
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
            {signed(amount - current.atRetirement)} vs. <strong>{usd(current.atRetirement)}</strong> in
            the current plan
          </div>
        )}
        <div className={s.track}>
          <div
            style={{
              width: Math.min(100, future ? (100 * amount) / future : 100) + '%',
              background: gap < 0 ? 'var(--caution)' : 'var(--mint)',
            }}
          />
        </div>
        <div className={u.spread}>
          <span>
            Target <strong>{usd(future)}</strong>
          </span>
          {future > 0 && <strong>{pct(amount / future)} funded</strong>}
        </div>
        <div className={u.spread}>
          <small>
            {usd(today)} today · {usd(plan.retirement.spendCents)}/month at a{' '}
            {plan.retirement.withdrawal}% withdrawal rate
          </small>
          <a className={u.link} href="#independent-retirement">
            Retirement by partner ↓
          </a>
        </div>
      </div>
      <div className={u.rule}>
        <Timeline
          {...props}
          path={path}
          m={m}
          select={select}
          years={years}
          setYears={(n) => {
            setYears(n)
            select(horizon)
          }}
        />
      </div>
      {accounts ? (
        <>
          <OwnerProjection key={changed + '-' + (m > horizon)} {...props} m={m} accounts={accounts} />
          <AccountAccess {...props} end={end} m={m} select={select} accounts={accounts} />
        </>
      ) : (
        <p className={u.warn}>Account totals exceed the supported range for this month.</p>
      )}
      <ChartData path={path} changed={changed} />
      <small>
        Before taxes, assuming fixed monthly deposits, {plan.retirement.growth}% annual growth on new
        savings and {plan.retirement.inflation}% inflation. Working income covers expenses until both
        retire.
      </small>
    </section>
  )
}
