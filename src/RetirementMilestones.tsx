import { ages, duration } from './projection'
import type { BridgeOptions, Coast, Funder } from './projection'
import type { ComparisonProps } from './RetirementProjection'
import { usd } from './money'
import { cx, Line, Select, u } from './ui'
import s from './Retirement.module.css'

export function EarlierRetirement({
  plan,
  b,
  coast,
  baseline,
  changed,
  options,
  change,
  funder,
}: ComparisonProps & {
  baseline: Coast
  options: BridgeOptions
  change: (options: BridgeOptions) => void
  funder: Funder
}) {
  const until = coast.bridgeOwner
  const sameAge = plan.partners[0].age === plan.partners[1].age
  const funderName = coast.customFunding
    ? 'your individual funding split'
    : funder === 'proportional'
      ? 'the shared split'
      : b.names[funder === 'a' ? 0 : 1]
  const current = baseline.scenarios[0]
  const adjusted = coast.scenarios[1]
  const time = (m: number) => (m < 0 ? 'Not reached' : m === 0 ? 'Now' : ages(plan, m))
  function milestone(label: string, a: number, b: number) {
    const difference = a - b
    return (
      <tr>
        <td>{label}</td>
        <td>{time(a)}</td>
        {changed && (
          <>
            <td>{time(b)}</td>
            <td>
              {a < 0 || b < 0 || !difference
                ? '—'
                : Math.abs(difference) + ' mo ' + (difference > 0 ? 'earlier' : 'later')}
            </td>
          </>
        )}
      </tr>
    )
  }
  return (
    <details className={u.panel}>
      <summary>Earlier retirement &amp; brokerage bridge</summary>
      <section className={u.stack} aria-label="Retirement milestones">
        <p>
          This separate estimate assumes each person keeps contributing until the milestone or their
          retirement age, even if they planned to stop deposits earlier.
        </p>
        <div className={u.scroll}>
          <table>
            <thead>
              <tr>
                <th>{sameAge ? 'Age' : 'Ages · ' + b.names.join(' / ')}</th>
                <th>Current</th>
                {changed && (
                  <>
                    <th>Adjusted</th>
                    <th>Change</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {milestone('Can stop contributions', current.crossing, adjusted.crossing)}
              {milestone(
                'Withdrawals cover spending',
                current.early?.month ?? -1,
                adjusted.early?.month ?? -1,
              )}
            </tbody>
          </table>
        </div>
        <small>
          You can stop contributions when the portfolio can grow to your retirement target on its own.
          The spending test uses a {plan.retirement.withdrawal}% withdrawal rate before checking account
          access.
        </small>
        <section className={cx(u.rule, u.stack)} aria-label="Brokerage bridge">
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
          <div className={changed ? u.two : undefined}>
            {[current, adjusted].slice(0, changed ? 2 : 1).map(({ early }, i) => {
              const title = i ? 'Adjusted' : 'Current'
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
                    {month === (i ? coast : baseline).path.length - 1
                      ? 'At the goal'
                      : 'Early retirement'}{' '}
                    · {ages(plan, month, b.names)}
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
              inflation and the remaining balance earns {options.cash ? 0 : plan.retirement.growth}% a
              year. The extra monthly amount uses {funderName}. Deposits start next month and end at
              early retirement or each partner’s goal age, whichever comes first. The estimate holds the
              date shown fixed. Investing more can move that date earlier.
            </small>
          </div>
        </section>
      </section>
    </details>
  )
}
