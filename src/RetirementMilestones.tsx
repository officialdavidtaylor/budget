import { useState } from 'react'
import { ages, duration, nominal, retirementAccessMonths } from './projection'
import type { BridgeOptions, Coast, Funder } from './projection'
import type { EditorProps } from './Monthly'
import { usd } from './money'
import { cx, Line, Select, u } from './ui'
import s from './Retirement.module.css'

export type ScenarioProps = Pick<EditorProps, 'b' | 'plan'> & { coast: Coast }

export function Milestones({ plan, b, coast, open }: ScenarioProps & { open: boolean }) {
  const [current, extra] = coast.scenarios
  const H = coast.path.length - 1
  const simulating = current.monthly !== extra.monthly
  const age = (m: number | undefined, i: number, early: boolean) => {
    if (m === undefined || m < 0) return 'Not reached'
    if (early && m === H) return 'At goal'
    if (m === 0) return 'Now'
    return duration(plan.partners[i].age! * 12 + m)
  }
  const milestone = (
    title: string,
    description: string,
    first?: number,
    second?: number,
    early = false,
  ) => (
    <div className={u.tight}>
      <h3>{title}</h3>
      {b.names.map((name, i) => (
        <div key={i} className={u.spread}>
          <span className={u.muted}>{name}</span>
          <strong>
            {age(first, i, early)}
            {simulating && <span className={u.good}> → {age(second, i, early)}</span>}
          </strong>
        </div>
      ))}
      <small>{description}</small>
    </div>
  )
  return (
    <section className={cx(u.panel, u.stack)} aria-label="Retirement milestones">
      <div className={u.spread}>
        <h2>Retirement milestones</h2>
        {simulating && (
          <small>
            Current → <span className={u.good}>With extra</span>
          </small>
        )}
      </div>
      <div className={cx(u.three, s.milestones)}>
        {milestone(
          'Coast FIRE',
          'Your investments can grow to the retirement target without further contributions.',
          current.crossing,
          extra.crossing,
        )}
        {milestone(
          'Early retirement',
          'At a ' +
            plan.retirement.withdrawal +
            '% annual withdrawal rate, your portfolio covers projected monthly expenses.',
          current.early?.month,
          extra.early?.month,
          true,
        )}
        <div className={u.tight}>
          <h3>Retirement goal age</h3>
          {plan.partners.map((person, i) => (
            <Line key={i} label={b.names[i]} value={duration(person.retire! * 12)} />
          ))}
          <small>
            You set these ages in assumptions. The household target uses the later date, {nominal(H)}.
          </small>
        </div>
      </div>
      <div className={cx(u.rule, u.spread)}>
        <small>
          Coast FIRE and early retirement each assume you keep investing until that milestone or your
          goal age.
        </small>
        {open && (
          <a href="#brokerage-bridge">
            {simulating && 'With extra · '}
            {bridgeSummary(extra.early)} ↓
          </a>
        )}
      </div>
    </section>
  )
}
function bridgeSummary(early: Coast['scenarios'][number]['early']) {
  if (!early?.coverage) return 'Check brokerage bridge'
  if (!early.length) return 'No bridge needed'
  const { gap, additional } = early.coverage
  if (!gap) return 'Brokerage bridge covered'
  return additional
    ? 'Brokerage bridge needs ' + usd(additional) + ' more per month'
    : usd(gap) + ' brokerage gap'
}

export function AccountAccess({ plan, b, coast }: ScenarioProps) {
  const H = coast.path.length - 1
  const [date, setDate] = useState<number | 'coast' | 'retirement'>('coast')
  const m = date === 'coast' ? coast.last : date === 'retirement' ? H : Math.min(H, date)
  const [current, extra] = coast.accessAt(m)
  const hasHsa = current.hsa > 0 || extra.hsa > 0
  const sameAge = plan.partners[0].age === plan.partners[1].age
  const row = (label: string, key: keyof typeof current, note?: string) => (
    <tr>
      <td>
        {label}
        {note && <small>{note}</small>}
      </td>
      <td>{usd(current[key])}</td>
      <td>{usd(extra[key])}</td>
    </tr>
  )
  const dates = [
    [0, 'Today'],
    ['coast', 'Planned coast'],
    ['retirement', 'Goal age'],
  ] as const
  return (
    <section className={cx(u.panel, u.tight)} aria-label="Account access">
      <div className={u.spread}>
        <h2>Account access</h2>
        <div className={u.row}>
          {plan.partners.map((person, i) => {
            const month = retirementAccessMonths - person.age! * 12
            if (month <= 0 || month > H || (i && sameAge)) return null
            return (
              <button key={i} className={u.link} onClick={() => setDate(month)}>
                {sameAge ? 'Jump to 59½' : b.names[i] + ' at 59½'}
              </button>
            )
          })}
        </div>
      </div>
      <div className={s.dates}>
        {dates.map(([key, label]) => (
          <button key={key} aria-pressed={date === key} onClick={() => setDate(key)}>
            {label}
          </button>
        ))}
      </div>
      <div>
        <div className={u.spread}>
          {plan.partners.map((v, i) => (
            <small key={i}>
              {b.names[i]} · {duration(v.age! * 12 + m)}
            </small>
          ))}
        </div>
        <input
          type="range"
          aria-label="Account access month"
          aria-valuetext={nominal(m) + ', ages ' + ages(plan, m)}
          min={0}
          max={H}
          value={m}
          onChange={(e) => {
            const month = +e.target.value
            setDate(month === coast.last ? 'coast' : month === H ? 'retirement' : month)
          }}
        />
      </div>
      <div className={u.scroll}>
        <table className={s.access}>
          <thead>
            <tr>
              <th>Account</th>
              <th>Current</th>
              <th>With extra</th>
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
          Choose an account type in Retirement assumptions & balances to include unclassified money in
          available or reserved funds.
        </small>
      )}
      <small>
        Balances before taxes, assuming deposits end at each partner’s coast age. We count retirement
        accounts as available at the owner’s age 59½.
      </small>
      <details>
        <summary>How access works</summary>
        <p>
          Brokerage funds have no age cutoff. For shared retirement balances we use the younger partner’s
          age. Monthly investments follow each partner’s share and default to brokerage. The 59½ estimate
          uses the usual{' '}
          <a href="https://www.irs.gov/taxtopics/tc558" target="_blank" rel="noreferrer">
            federal early withdrawal threshold
          </a>
          . Plan rules, exceptions and Roth holding periods can affect withdrawals.
          {hasHsa &&
            ' HSAs can cover qualified medical expenses earlier. For other uses we count them from age 65.'}
          {current.unknown > 0 && ' Unclassified balances still count toward the retirement target.'}
        </p>
      </details>
    </section>
  )
}
export function BrokerageBridge({
  plan,
  b,
  coast,
  options,
  change,
  funder,
}: ScenarioProps & {
  options: BridgeOptions
  change: (options: BridgeOptions) => void
  funder: Funder
}) {
  const until = coast.bridgeOwner
  const sameAge = plan.partners[0].age === plan.partners[1].age
  const funderName = funder === 'proportional' ? 'the shared split' : b.names[funder === 'a' ? 0 : 1]
  return (
    <section id="brokerage-bridge" className={cx(u.panel, u.stack)} aria-label="Brokerage bridge">
      <div className={u.spread}>
        <h2>Brokerage bridge to 59½</h2>
        {!sameAge && (
          <Select
            label="Cover expenses until"
            value={until}
            options={{ a: b.names[0] + ' turns 59½', b: b.names[1] + ' turns 59½' }}
            change={(until) => change({ ...options, until })}
          />
        )}
      </div>
      <p>
        Can your brokerage alone cover expenses from early retirement until{' '}
        {sameAge ? 'you both turn' : b.names[until === 'a' ? 0 : 1] + ' turns'} 59½?
      </p>
      <div className={u.two}>
        {coast.scenarios.map(({ early }, i) => {
          const title = i ? 'With extra' : 'Current'
          if (!early?.coverage)
            return (
              <section key={i} className={cx(s.bridge, u.tight)} aria-label={title}>
                <h3>{title}</h3>
                <p>
                  {early
                    ? 'The bridge cost exceeds the supported range. Check inflation and returns.'
                    : 'Withdrawals don’t cover expenses by the goal date. There’s no early retirement date to check.'}
                </p>
              </section>
            )
          const { month, length, expenses, income, brokerage, coverage } = early
          const { required, gap, additional } = coverage
          return (
            <section key={i} className={cx(s.bridge, u.tight)} aria-label={title}>
              <div className={u.spread}>
                <h3>{title}</h3>
                <strong className={gap ? u.bad : u.good}>
                  {!length ? 'No bridge needed' : gap ? usd(gap) + ' short' : 'Bridge covered'}
                </strong>
              </div>
              <small>
                {month === coast.path.length - 1 ? 'At the goal' : 'Early retirement'} · Ages{' '}
                {ages(plan, month)}
                {length > 0 && ' · ' + duration(length) + ' to cover'}
              </small>
              <Line label="Monthly expenses" value={usd(expenses)} />
              <Line
                label={'Monthly withdrawal at ' + plan.retirement.withdrawal + '% yearly'}
                value={usd(income)}
              />
              {length > 0 && (
                <div className={cx(u.rule, u.tight)}>
                  <Line label="Brokerage at retirement" value={usd(brokerage)} />
                  <Line label="Brokerage needed" value={usd(required)} />
                </div>
              )}
              <div className={u.rule}>
                {additional === null ? (
                  <p className={u.warn}>
                    {month === 0
                      ? 'Retiring now leaves no months to save.'
                      : 'No deposits available from this funder.'}
                  </p>
                ) : (
                  <Line label="More to invest per month" value={usd(additional)} />
                )}
              </div>
            </section>
          )
        })}
      </div>
      <div className={u.tight}>
        <label className={u.check}>
          <input
            type="checkbox"
            checked={!!options.cash}
            onChange={(e) => change({ ...options, cash: e.target.checked })}
          />
          Assume 0% return on brokerage funds during the bridge
        </label>
        <small>
          The first payment is due at retirement. Expenses follow {plan.retirement.inflation}% annual
          inflation and the remaining balance earns {options.cash ? 0 : plan.retirement.growth}% a year.
          The extra monthly amount uses {funderName}. Deposits start next month and end at early
          retirement or each partner’s goal age, whichever comes first. The estimate holds the date shown
          fixed. Investing more can move that date earlier.
        </small>
      </div>
    </section>
  )
}
