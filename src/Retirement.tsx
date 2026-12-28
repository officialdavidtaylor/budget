import { useState } from 'react'
import { ChevronDown, Plus, RotateCcw, SlidersHorizontal, Trash2, X } from 'lucide-react'
import { ages, duration, nominal, project } from './projection'
import { AccountAccess, BrokerageBridge, Milestones } from './RetirementMilestones'
import type { ScenarioProps } from './RetirementMilestones'
import type { BridgeOptions, Projection, Funder, Max401k } from './projection'
import { accountTypes, newId } from './model'
import { employeeLimit } from './pay'
import type { Balance, Person } from './model'
import type { EditorProps } from './Monthly'
import { cents, monthly, pct, signed, sum, usd } from './money'
import type { Cents } from './money'
import { cx, Line, Money, Num, Select, u } from './ui'
import s from './Retirement.module.css'

function Assumptions({ plan, b, update }: EditorProps) {
  const r = plan.retirement
  const set = (v: Partial<typeof r>) => update({ ...plan, retirement: { ...r, ...v } })
  return (
    <div className={u.stack}>
      <div className={u.two}>
        <div className={u.stack}>
          <Money
            label="Monthly retirement spending in today’s dollars"
            value={r.spendCents}
            change={(spendCents) => set({ spendCents })}
          />
          <div className={u.fields}>
            <Num
              label="Inflation (%)"
              decimal
              min={-99.999999}
              max={1000}
              value={r.inflation}
              change={(inflation) => set({ inflation })}
            />
            <Num
              label="Annual return (%)"
              decimal
              min={-99.999999}
              max={1000}
              value={r.growth}
              change={(growth) => set({ growth })}
            />
            <Num
              label="Withdrawal rate (%)"
              decimal
              min={0.000001}
              max={4}
              value={r.withdrawal}
              change={(withdrawal) => set({ withdrawal })}
            />
            <label className={u.check}>
              <input
                type="checkbox"
                checked={r.includeHsa}
                onChange={(e) => set({ includeHsa: e.target.checked })}
              />
              Include future payroll HSA savings
            </label>
          </div>
        </div>
        <div className={u.stack}>
          {plan.partners.map((p, i) => {
            const change = (v: Partial<Person>) => {
              const partners = structuredClone(plan.partners)
              partners[i] = { ...p, ...v }
              update({ ...plan, partners })
            }
            return (
              <div className={u.tight} key={i}>
                <h3>{b.names[i]}</h3>
                <div className={s.ageFields}>
                  <Num label="Current age" value={p.age} change={(age) => change({ age })} />
                  <Num
                    label="Coast age"
                    hint="The age when you no longer need to contribute because your investments can grow to your retirement target on their own."
                    value={p.stop}
                    change={(stop) => change({ stop })}
                  />
                  <Num
                    label="Retirement goal age"
                    value={p.retire}
                    change={(retire) => change({ retire })}
                  />
                </div>
                {(p.age == null ||
                  p.retire == null ||
                  p.stop == null ||
                  p.age > p.stop ||
                  p.stop > p.retire) && (
                  <small className={u.bad}>
                    Choose a coast age from the current age through retirement.
                  </small>
                )}
              </div>
            )
          })}
        </div>
      </div>
      <div className={cx(u.spread, u.rule)}>
        <h3>Existing investments</h3>
        <button
          className={u.mini}
          onClick={() =>
            update({
              ...plan,
              balances: [
                ...plan.balances,
                {
                  id: newId(),
                  name: '',
                  amountCents: null,
                  growth: null,
                  owner: 'shared',
                },
              ],
            })
          }
        >
          <Plus size={15} /> Add balance
        </button>
      </div>
      {plan.balances.map((v) => {
        const change = (patch: Partial<Balance>) =>
          update({
            ...plan,
            balances: plan.balances.map((a) => (a.id === v.id ? { ...a, ...patch } : a)),
          })
        return (
          <div key={v.id} className={s.holding}>
            <label className={u.field}>
              Account
              <input
                placeholder="Investments"
                value={v.name}
                maxLength={64}
                onChange={(e) => change({ name: e.target.value })}
              />
            </label>
            <Select
              label="Account type"
              value={v.accountType ?? ''}
              options={{ '': 'Choose type', ...accountTypes }}
              change={(accountType) => change({ accountType: accountType || undefined })}
            />
            <Select
              label="Owner"
              value={v.owner}
              options={{ shared: 'Shared', a: b.names[0], b: b.names[1] }}
              change={(owner) => change({ owner })}
            />
            <Money
              label="Balance"
              value={v.amountCents}
              change={(amountCents) => change({ amountCents })}
            />
            <Num
              label="Return (%)"
              value={v.growth}
              placeholder={String(r.growth ?? '')}
              decimal
              min={-99.999999}
              max={1000}
              change={(growth) => change({ growth })}
            />
            <button
              className={u.icon}
              aria-label={'Remove balance ' + v.name}
              onClick={() => update({ ...plan, balances: plan.balances.filter((a) => a.id !== v.id) })}
            >
              <Trash2 size={16} />
            </button>
          </div>
        )
      })}
      <p>
        Enter shared investments once. Choose an account type to see when funds become available. Leave
        the return blank to use the annual return above. Include anticipated taxes and healthcare in
        spending, then subtract reliable outside income.
      </p>
      {b.investmentRows.length > 0 && (
        <div className={cx(u.rule, u.tight)}>
          <h3>Monthly investments</h3>
          <small>
            These items count toward retirement in your monthly plan. Payroll contributions are included
            separately.
          </small>
          <div className={u.fields}>
            {b.investmentRows.map((item) => (
              <Select
                key={item.id}
                label={item.name + ' · ' + usd(item.amount) + ' / month'}
                value={item.accountType ?? 'brokerage'}
                options={accountTypes}
                change={(accountType) =>
                  update({
                    ...plan,
                    expenses: plan.expenses.map((e) => (e.id === item.id ? { ...e, accountType } : e)),
                  })
                }
              />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
function Summary({ result, b }: { result: Projection; b: EditorProps['b'] }) {
  const base = result.base,
    coast = base?.coast
  return (
    <section className={cx(u.panel, u.stack)}>
      <h2>Household target</h2>
      <Line label="Today’s dollars" value={usd(result.today)} />
      <Line label={'At the goal ' + nominal(result.horizon)} value={usd(result.future)} />
      {base ? (
        <>
          <div className={u.rule}>
            <p>Projected assets at the goal</p>
            <div className={u.value}>{usd(base.assets)}</div>
            <div className={s.track}>
              <div style={{ width: Math.min(100, base.funded * 100) + '%' }} />
            </div>
            <div className={u.spread}>
              <small>{pct(base.funded)} funded</small>
              <strong className={base.surplus < 0 ? u.bad : u.good}>
                {usd(Math.abs(base.surplus))} {base.surplus < 0 ? 'gap' : 'surplus'}
              </strong>
            </div>
          </div>
          <p>
            Includes monthly deposits and employer contributions until each person’s retirement goal age.
          </p>
          <h3 className={u.rule}>Monthly savings to coast</h3>
          {coast ? (
            <>
              {!base.gap && <div className={u.good}>Can coast now</div>}
              {coast.required ? (
                <div className={u.scroll}>
                  <table>
                    <thead>
                      <tr>
                        <th>Partner</th>
                        <th>Current</th>
                        <th>Required</th>
                        <th>Change</th>
                      </tr>
                    </thead>
                    <tbody>
                      {b.names.map((name, i) => (
                        <tr key={i}>
                          <td>{name}</td>
                          <td>{usd(b.savings[i])}</td>
                          <td>{usd(coast.required![i])}</td>
                          <td>{signed(coast.required![i] - b.savings[i])}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className={u.warn}>
                  No saving time. Unfunded amount of {usd(base.gap)} at retirement.
                </p>
              )}
              {coast.required?.map(
                (v, i) =>
                  v > b.savings[i] + b.slosh[i] && (
                    <div key={i} className={u.warn}>
                      {b.names[i]} needs {usd(v - b.savings[i] - b.slosh[i])} beyond available slosh.
                    </div>
                  ),
              )}
              <small>
                Required deposits include existing employer match. Each partner stops at their selected
                age.
              </small>
            </>
          ) : (
            <p className={u.warn}>Check both coast ages to calculate your coast plan.</p>
          )}
        </>
      ) : (
        <p>Complete the balances and cover your monthly plan to see projections.</p>
      )}
    </section>
  )
}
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
function Comparison({ plan, coast }: ScenarioProps) {
  const [now, extra] = coast.scenarios
  const H = coast.path.length - 1
  const time = (m: number) =>
    m < 0 ? 'Not reached' : m === H ? 'At goal' : m === 0 ? 'Now' : duration(m)
  const timing = (label: string, current: number, proposed: number) => (
    <tr>
      <td>{label}</td>
      <td>{time(current)}</td>
      <td>{time(proposed)}</td>
      <td>{current < 0 || proposed < 0 ? '—' : current - proposed + ' mo'}</td>
    </tr>
  )
  const rows: [string, number, number][] = [
    ['Monthly investment', now.monthly, extra.monthly],
    ['Coast FIRE today', coast.path[0].need, coast.path[0].need],
    ['Needed to coast', coast.path[coast.last].need, coast.path[coast.last].need],
    ['At planned coast', now.atStop, extra.atStop],
    ['Surplus or gap', now.difference, extra.difference],
    ['At retirement goal', now.atRetirement, extra.atRetirement],
  ]
  return (
    <>
      <div className={u.scroll}>
        <table className={s.compare}>
          <thead>
            <tr>
              <th>Time to reach</th>
              <th>Current</th>
              <th>With extra</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody>
            {timing('Coast FIRE', now.crossing, extra.crossing)}
            {timing('Early retirement', now.early?.month ?? -1, extra.early?.month ?? -1)}
            {rows.map(([label, x, y]) => (
              <tr key={label}>
                <td>{label}</td>
                <td>{usd(x)}</td>
                <td>{usd(y)}</td>
                <td>{signed(y - x)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {coast.scenarios.map(
        (v, i) =>
          v.crossing < 0 && (
            <small key={i}>
              {i ? 'With extra' : 'Current'} · Not reached by retirement. Remaining gap of {usd(v.miss)}.
            </small>
          ),
      )}
      <small>
        Planned coast {nominal(coast.last)} at ages {ages(plan, coast.last)}. Retirement goal{' '}
        {nominal(H)} at ages {ages(plan, H)}. Figures at each date use future dollars.
      </small>
    </>
  )
}
function Paths({ plan, coast }: ScenarioProps) {
  const { path, last, scenarios } = coast
  const H = path.length - 1
  const [selected, setSelected] = useState<number | null>(null)
  const m = Math.min(H, selected ?? last)
  const peak = Math.max(1, ...path.flatMap((p) => [p.need, ...p.balances]))
  const x = (month: number) => 20 + (960 * month) / (H || 1)
  const y = (value: number) => 224 - (204 * value) / peak
  const colors = ['var(--a)', 'var(--mint)', 'var(--caution)']
  const labels = ['Current', 'With extra', 'Required']
  const amounts = [...path[m].balances, path[m].need]
  return (
    <section className={cx(u.panel, u.stack)}>
      <div className={u.spread}>
        <h2>Path to Coast FIRE</h2>
        <small>
          Month {m} · Ages {ages(plan, m)}
        </small>
      </div>
      <p>
        Each line assumes deposits continue until each partner’s goal age. Circles mark the earliest
        month you could both coast. The dashed vertical line marks your planned coast date.
      </p>
      <div className={s.keys}>
        {labels.map((label, i) => (
          <div className={u.tight} key={label}>
            <small style={{ color: colors[i] }}>●　{label}</small>
            <strong>{usd(amounts[i])}</strong>
          </div>
        ))}
      </div>
      <svg
        className={s.plot}
        viewBox="0 0 1000 244"
        role="img"
        aria-label="Projected portfolio balances and required balance by month"
        preserveAspectRatio="none"
      >
        {[20, 71, 122, 173, 224].map((y) => (
          <path key={y} d={'M20 ' + y + 'H980'} stroke="var(--line)" />
        ))}
        <path d={'M' + x(last) + ' 6V230'} stroke="var(--muted)" strokeWidth="2" strokeDasharray="6 5" />
        {colors.map((color, i) => (
          <polyline
            key={i}
            points={path
              .map((row) => x(row.m) + ',' + y(i === 2 ? row.need : row.balances[i]))
              .join(' ')}
            fill="none"
            stroke={color}
            strokeWidth={i === 0 ? 3 : 2.5}
            strokeDasharray={i === 2 ? '5 5' : i === 1 ? '10 4' : undefined}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {scenarios.map(
          ({ crossing }, i) =>
            crossing >= 0 && (
              <circle
                key={i}
                cx={x(crossing)}
                cy={y(path[crossing].balances[i])}
                r={i ? 6 : 9}
                fill={colors[i]}
                stroke="var(--panel)"
                strokeWidth="2"
              />
            ),
        )}
        <path d={'M' + x(m) + ' 6V230'} stroke="white" opacity=".5" />
      </svg>
      <div>
        <input
          type="range"
          aria-label="Projection month"
          value={m}
          min={0}
          max={H}
          onChange={(e) => setSelected(+e.target.value)}
        />
        <div className={u.spread}>
          <small>Today</small>
          <small>Retirement goal · {duration(H)}</small>
        </div>
      </div>
      <details>
        <summary>Monthly chart data</summary>
        <div className={cx(u.scroll, s.data)}>
          <table>
            <thead>
              <tr>
                <th>Month</th>
                <th>Required</th>
                <th>Current</th>
                <th>With extra</th>
              </tr>
            </thead>
            <tbody>
              {path.map((row) => (
                <tr key={row.m}>
                  <td>{row.m}</td>
                  <td>{usd(row.need)}</td>
                  <td>{usd(row.balances[0])}</td>
                  <td>{usd(row.balances[1])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  )
}
export function Retirement(props: EditorProps) {
  const { plan, b } = props
  const [extra, setExtra] = useState<Cents | null>(cents(0))
  const [funder, setFunder] = useState<Funder>('proportional')
  const [max401k, setMax401k] = useState<Max401k>([null, null])
  const [bridge, setBridge] = useState<BridgeOptions>({})
  const [open, setOpen] = useState(true)
  const [setup, setSetup] = useState(!plan.retirement.spendCents)
  const [key, setKey] = useState(0)
  const reset = () => {
    setExtra(cents(0))
    setFunder('proportional')
    setMax401k([null, null])
    setBridge({})
    setKey((v) => v + 1)
  }
  let result
  let rangeError = false
  try {
    result = project(plan, b, extra ?? 0, funder, max401k, bridge)
  } catch {
    rangeError = true
  }
  const coast = result?.base?.coast
  return (
    <>
      <section className={cx(u.panel, u.stack)}>
        <button className={u.spread} aria-expanded={setup} onClick={() => setSetup(!setup)}>
          <span className={u.row}>
            <SlidersHorizontal size={18} /> Retirement assumptions & balances
          </span>
          <span className={u.row}>
            <small>
              {usd(plan.retirement.spendCents)} / month · {plan.retirement.growth ?? '—'}% return
            </small>
            <ChevronDown size={17} />
          </span>
        </button>
        {setup && <Assumptions {...props} />}
      </section>
      {rangeError && (
        <div className={u.warn}>
          The projection exceeds the supported range. Adjust the amounts or rates.{' '}
          <button onClick={reset}>Reset simulation</button>
        </div>
      )}
      {!rangeError && !result && (
        <div className={u.notice}>
          Enter monthly spending, rates and retirement ages to see your target. Withdrawal must be above
          zero and at most 4%.
        </div>
      )}
      {coast && <Milestones {...props} coast={coast} open={open} />}
      {result && (
        <div className={coast && open ? s.columns : u.stack}>
          <Summary result={result} b={b} />
          {coast &&
            (open ? (
              <section className={cx(u.panel, u.stack, s.simulator)}>
                <div className={u.spread}>
                  <h2>Coast FIRE simulator</h2>
                  <div className={u.row}>
                    <button className={u.link} onClick={reset}>
                      <RotateCcw size={14} /> Reset
                    </button>
                    <button
                      className={u.icon}
                      aria-label="Close simulator"
                      onClick={() => {
                        reset()
                        setOpen(false)
                      }}
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>
                <div className={u.tight}>
                  <h3>Brokerage</h3>
                  <div className={u.fields}>
                    <Money key={key} label="Extra per month" value={extra} change={setExtra} />
                    <Select
                      label="Funded by"
                      value={funder}
                      options={{ proportional: 'Shared', a: b.names[0], b: b.names[1] }}
                      change={setFunder}
                    />
                  </div>
                  <div className={s.slider}>
                    <input
                      type="range"
                      aria-label="Extra monthly investment"
                      min="0"
                      max={Math.max(250000, extra ?? 0)}
                      value={extra ?? 0}
                      step={2500}
                      onChange={(e) => {
                        setExtra(cents(+e.target.value))
                        setKey(key + 1)
                      }}
                    />
                    <button
                      className={u.mini}
                      onClick={() => {
                        setExtra(sum(extra ?? 0, 50000))
                        setKey(key + 1)
                      }}
                    >
                      +$500.00
                    </button>
                  </div>
                </div>
                <MaxContributions {...props} coast={coast} change={setMax401k} />
                <div className={cx(u.notice, u.tight)}>
                  {b.names.map((name, i) => (
                    <div key={i} className={u.tight}>
                      <Line
                        label={
                          name +
                          ' adds ' +
                          usd(sum(coast.assigned[i], coast.deferrals[i].monthlyAdded)) +
                          ' / month'
                        }
                        value={
                          coast.remaining[i] < 0 ? (
                            <span className={u.bad}>
                              {usd(-coast.remaining[i])} short · hypothetical
                            </span>
                          ) : (
                            usd(coast.remaining[i]) + ' slosh'
                          )
                        }
                      />
                      {(coast.deferrals[i].added > 0 || coast.deferrals[i].cashChange !== 0) && (
                        <small>
                          Take-home {signed(coast.deferrals[i].cashChange)} · Brokerage{' '}
                          {signed(coast.assigned[i])}
                        </small>
                      )}
                      {coast.months[i] === 0 &&
                        (coast.assigned[i] > 0 || coast.deferrals[i].added > 0) && (
                          <small>Inactive at the planned coast age. No amount is redirected.</small>
                        )}
                    </div>
                  ))}
                </div>
                <Comparison {...props} coast={coast} />
              </section>
            ) : (
              <button className={u.button} onClick={() => setOpen(true)}>
                Open Coast FIRE simulator
              </button>
            ))}
          {open && coast && <AccountAccess {...props} coast={coast} />}
        </div>
      )}
      {open && coast && (
        <>
          <BrokerageBridge
            {...props}
            coast={coast}
            options={bridge}
            change={setBridge}
            funder={funder}
          />
          <Paths {...props} coast={coast} />
        </>
      )}
      <p>
        Experiments are temporary. Brokerage deposits use after-tax cash. Extra 401(k) deposits update
        estimated take-home pay and employer matching. Expense shares stay fixed. Projections assume flat
        monthly contributions, constant returns and no volatility. Working income covers expenses until
        both retire. The bridge tests withdrawals separately from the accumulation projections.
      </p>
    </>
  )
}
