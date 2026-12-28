import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { nominal, project } from './projection'
import type { BridgeOptions, Funder, Max401k } from './projection'
import { Accounts, OwnerLabel } from './RetirementAccounts'
import { IndependentRetirement } from './IndependentRetirement'
import { EarlierRetirement } from './RetirementMilestones'
import { MonthlyComparison, RetirementProjection } from './RetirementProjection'
import type { ScenarioProps } from './RetirementProjection'
import { scheduleOf, withSchedule } from './retirementTimeline'
import type { Schedule } from './retirementTimeline'
import { investmentOwner, ownerNames } from './model'
import type { Owner } from './model'
import { employeeLimit } from './pay'
import type { EditorProps } from './Monthly'
import { cents, monthly, signed, usd } from './money'
import type { Cents, Pair } from './money'
import { cx, Line, Money, Select, u } from './ui'
import s from './Retirement.module.css'

function MaxContributions({ plan, b, coast, change }: ScenarioProps & { change: (v: Max401k) => void }) {
  return (
    <div className={cx(u.tight, u.rule)}>
      <h3>401(k) contributions</h3>
      <small>Monthly increases are averages above your current contributions.</small>
      <div className={cx(u.fields, s.deferrals)}>
        {coast.deferrals.map((d, i) => {
          const { current, choice, added, room, matchRoom, maxMatch, matchCapped } = d
          const pay = b.pay[i]
          const name = b.names[i]
          const type = choice?.type ?? (pay.roth && !pay.traditional ? 'roth' : 'traditional')
          const set = (next: Max401k[number]) => {
            const choices: Max401k = [coast.deferrals[0].choice, coast.deferrals[1].choice]
            choices[i] = next
            change(choices)
          }
          let status = ''
          if (!pay.gross) status = 'No wages'
          else if (plan.partners[i].age === plan.partners[i].retire) status = 'Already at retirement'
          else if (current > d.limit) status = 'Above limit · review Income'
          else if (!room) status = 'Already at the employee limit'
          const option = (
            target: 'current' | 'match' | 'limit',
            label: string,
            detail: string,
            disabled = false,
          ) => (
            <label className={s.target}>
              <input
                type="radio"
                name={'401k-' + i}
                aria-label={label}
                aria-describedby={'401k-' + i + '-' + target}
                value={target}
                checked={(choice?.target ?? 'current') === target}
                disabled={disabled}
                onChange={() => set(target === 'current' ? null : { target, type })}
              />
              <span>{label}</span>
              <span id={'401k-' + i + '-' + target}>{detail}</span>
            </label>
          )
          const title = name + '’s 401(k)'
          return (
            <div className={s.deferral} key={i}>
              <strong>{title}</strong>
              {status ? (
                <small>
                  {status} · {usd(current)} / year
                </small>
              ) : (
                <div role="radiogroup" aria-label={title}>
                  {option('current', 'Current', usd(current) + ' / year')}
                  {option(
                    'match',
                    matchCapped ? 'Max possible match' : 'Full employer match',
                    matchRoom
                      ? signed(monthly(matchRoom)) + ' / mo'
                      : maxMatch
                        ? 'Already met'
                        : 'None set',
                    !matchRoom,
                  )}
                  {option('limit', 'Employee limit', signed(monthly(room)) + ' / mo')}
                </div>
              )}
              {choice && (
                <>
                  <Select
                    label={name + ' adds ' + usd(added) + ' / year'}
                    value={choice.type}
                    options={{ traditional: 'Traditional 401(k)', roth: 'Roth 401(k)' }}
                    change={(type) => set({ ...choice, type })}
                  />
                  <Line label="Employee total" value={usd(current + added) + ' / year'} />
                </>
              )}
              <Line label="Employer match" value={usd(d.match) + ' / year'} />
              {d.monthlyMatchAdded > 0 && (
                <strong className={u.good}>{signed(d.monthlyMatchAdded)} / month from employer</strong>
              )}
              {matchRoom > 0 && room > matchRoom && (
                <small>
                  After the full match, add {usd(monthly(room - matchRoom))} more per month to reach the
                  employee limit.
                </small>
              )}
              {matchCapped && <small>Contribution limits prevent earning the full match.</small>}
            </div>
          )
        })}
      </div>
      <small>
        Roth and traditional contributions share the {usd(employeeLimit)} employee limit for 2026.
        Employer matching is separate. Pay and total contribution limits may lower your maximum. Catch-up
        contributions are excluded.
        {coast.deferrals.some((d) => d.choice) &&
          ' Traditional contributions can lower income taxes today. Roth contributions use after-tax pay.'}
      </small>
    </div>
  )
}
function CashImpact({ b, coast }: ScenarioProps) {
  return (
    <div className={cx(u.notice, u.tight)} aria-live="polite">
      <h3>Monthly cash after adjustments</h3>
      {b.names.map((name, i) => {
        const d = coast.deferrals[i]
        const cash = coast.remaining[i]
        return (
          <div key={i} className={u.rule}>
            <Line
              label={name}
              value={
                cash < 0 ? (
                  <span className={u.bad}>{usd(-cash)} short · hypothetical</span>
                ) : (
                  usd(cash) + ' slosh'
                )
              }
            />
            <small>
              Take-home {signed(d.cashChange)} · Cash deposits {signed(coast.cashDelta[i])}
            </small>
            {coast.months[i] === 0 && (coast.cashDelta[i] !== 0 || d.added > 0) && (
              <p>Deposits have ended for {name}. Changes won’t count toward projected balances.</p>
            )}
          </div>
        )
      })}
    </div>
  )
}

function SavingsGuide({ plan, b, coast }: ScenarioProps) {
  const { required } = coast
  return (
    <details className={u.rule}>
      <summary>Monthly savings needed for the goal</summary>
      {required ? (
        <div className={u.tight}>
          {required.map((amount, i) => (
            <div key={i}>
              <Line label={b.names[i]} value={usd(amount) + ' / month'} />
              <small>
                {signed(amount - b.savings[i])} from current funding through age{' '}
                {plan.partners[i].stop ?? plan.partners[i].retire}
              </small>
              {amount > b.savings[i] + b.slosh[i] && (
                <p className={u.warn}>
                  {usd(amount - b.savings[i] - b.slosh[i])} beyond available slosh.
                </p>
              )}
            </div>
          ))}
          <small>
            Uses each person’s current share of funding, including employer contributions. Joint deposits
            are split between funders here.
          </small>
        </div>
      ) : (
        <p>There are no months left to contribute before the selected end ages.</p>
      )}
    </details>
  )
}

export function Retirement(props: EditorProps) {
  const { plan, b } = props
  const [extra, setExtra] = useState<Cents | null>(cents(0))
  const [weights, setWeights] = useState<Pair<Cents>>()
  const [dates, setDates] = useState<Schedule | null>(null)
  const [individual, setIndividual] = useState(false)
  const [funder, setFunder] = useState<Funder>('proportional')
  const [owner, setOwner] = useState<Owner>('shared')
  const [investments, setInvestments] = useState<Record<string, Cents>>({})
  const [max401k, setMax401k] = useState<Max401k>([null, null])
  const [bridge, setBridge] = useState<BridgeOptions>({})
  const [expanded, setExpanded] = useState(() => !window.matchMedia('(max-width: 900px)').matches)
  const [key, setKey] = useState(0)
  const [version, setVersion] = useState(0)
  const reset = () => {
    setExtra(cents(0))
    setDates(null)
    setWeights(undefined)
    setIndividual(false)
    setFunder('proportional')
    setOwner('shared')
    setInvestments({})
    setMax401k([null, null])
    setBridge({})
    setKey((v) => v + 1)
    setVersion((v) => v + 1)
  }
  const trial = withSchedule(plan, dates)
  let result
  let original
  let rangeError = false
  try {
    result = project(trial, b, extra ?? 0, funder, max401k, bridge, {
      owner,
      investments,
      extraWeights: weights,
    })
    original = dates
      ? project(plan, b, 0, funder, [null, null], bridge, { extraWeights: weights })
      : result
  } catch {
    rangeError = true
  }
  const coast = result?.base?.coast
  const baseline = original?.base?.coast
  const depositsChanged =
    !!extra ||
    !!coast?.deferrals.some((d) => d.added) ||
    b.investmentRows.some((v) => Object.hasOwn(investments, v.id) && investments[v.id] !== v.amount)
  const changed = !!dates || depositsChanged
  const controls = {
    individual,
    setIndividual,
    reset,
    extra: extra ?? cents(0),
    changeExtra: (amount: Cents, parts?: Pair<Cents>) => {
      if (parts) setWeights(amount ? parts : undefined)
      setExtra(amount)
      setKey((v) => v + 1)
    },
    changeDates: (next: Schedule) => {
      const saved = scheduleOf(plan)
      const same = next.every((d, i) => d.stop === saved[i].stop && d.retire === saved[i].retire)
      setDates(same ? null : next)
    },
  }
  const names = ownerNames(b.names)
  return (
    <>
      <Accounts
        {...props}
        update={(next) => {
          if (next.partners !== plan.partners) setDates(null)
          props.update(next)
        }}
      />
      {rangeError && (
        <div className={u.warn}>
          The projection exceeds the supported range. Adjust the amounts or rates.{' '}
          <button onClick={reset}>Reset simulation</button>
        </div>
      )}
      {!rangeError && !result && (
        <div className={u.notice}>
          Enter monthly spending, rates and retirement ages in Assumptions to see projections. Withdrawal
          must be above zero and at most 4%.
        </div>
      )}
      {result && !coast && (
        <section className={cx(u.panel, u.tight)}>
          <h2>Retirement target {nominal(result.horizon)}</h2>
          <div className={u.value}>{usd(result.future)}</div>
          <p>{usd(result.today)} in today’s dollars</p>
          <p>
            {result.base
              ? 'Check the contribution end ages in Assumptions.'
              : 'Complete your balances and cover the monthly plan to see projections.'}
          </p>
        </section>
      )}
      {result && coast && baseline && (
        <>
          <div className={expanded ? s.columns : u.stack}>
            <section className={cx(u.panel, u.stack, s.simulator)} aria-label="Contribution simulator">
              <div className={u.tight}>
                <div className={u.spread}>
                  <h2>
                    <button
                      className={s.toggle}
                      aria-expanded={expanded}
                      onClick={() => setExpanded(!expanded)}
                    >
                      Contribution simulator <ChevronDown size={17} />
                    </button>
                  </h2>
                </div>
                <small>
                  {!expanded && changed
                    ? usd(coast.scenarios[1].monthly) + ' / month · Temporary adjustments active'
                    : 'Try different monthly deposits without changing your saved plan.'}
                </small>
              </div>
              {expanded && (
                <>
                  {b.investmentRows.length > 0 && (
                    <div key={version} className={cx(u.tight, u.rule)}>
                      <h3>Monthly plan deposits</h3>
                      {b.investmentRows.map((v) => (
                        <div className={s.deposit} key={v.id}>
                          <div>
                            <OwnerLabel owner={investmentOwner(v)} name={names[investmentOwner(v)]} />
                            <small>Current {usd(v.amount)} / month</small>
                          </div>
                          <Money
                            label={v.name + ' per month'}
                            value={Object.hasOwn(investments, v.id) ? investments[v.id] : v.amount}
                            change={(amount) =>
                              setInvestments({ ...investments, [v.id]: amount ?? cents(0) })
                            }
                          />
                        </div>
                      ))}
                    </div>
                  )}
                  <div className={cx(u.tight, u.rule)}>
                    <h3>Additional brokerage deposit</h3>
                    <div className={s.slider}>
                      <Money key={key} label="Extra per month" value={extra} change={setExtra} />
                      <button
                        className={u.button}
                        disabled={!Number.isSafeInteger((extra ?? 0) + 50000)}
                        onClick={() => {
                          setExtra(cents((extra ?? 0) + 50000))
                          setKey(key + 1)
                        }}
                      >
                        +$500.00
                      </button>
                    </div>
                    <div className={u.fields}>
                      <Select<Funder | 'custom'>
                        label="Funded by"
                        value={weights ? 'custom' : funder}
                        options={{
                          proportional: 'Proportional',
                          a: b.names[0],
                          b: b.names[1],
                          custom: 'Individual amounts',
                        }}
                        change={(v) => {
                          if (v === 'custom') {
                            setIndividual(true)
                            setWeights(coast.assigned)
                          } else {
                            setWeights(undefined)
                            setFunder(v)
                          }
                        }}
                      />
                      <Select label="Brokerage owner" value={owner} options={names} change={setOwner} />
                    </div>
                  </div>
                  <MaxContributions {...props} plan={trial} coast={coast} change={setMax401k} />
                  {depositsChanged && <CashImpact {...props} coast={coast} />}
                  <SavingsGuide {...props} plan={trial} coast={coast} />
                </>
              )}
            </section>
            <RetirementProjection
              {...props}
              plan={trial}
              result={result}
              coast={coast}
              baseline={baseline}
              changed={changed}
              controls={controls}
            />
            {depositsChanged && <MonthlyComparison {...props} coast={coast} />}
          </div>
          <IndependentRetirement {...props} baseline={baseline} coast={coast} changed={changed} />
          <EarlierRetirement
            {...props}
            baseline={baseline}
            coast={coast}
            changed={changed}
            options={bridge}
            change={setBridge}
            funder={funder}
          />
        </>
      )}
    </>
  )
}
