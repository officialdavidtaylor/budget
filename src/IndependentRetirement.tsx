import { useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { retirementSplits } from './independence'
import { duration, nominal } from './projection'
import type { Coast } from './projection'
import type { EditorProps } from './Monthly'
import { pct, usd } from './money'
import { OwnerLabel } from './RetirementAccounts'
import { cx, u } from './ui'
import s from './Retirement.module.css'

type Props = EditorProps & { coast: Coast; baseline: Coast; changed: boolean }
type Estimate = ReturnType<Coast['independent']>[number]

function Splits({ plan, b, update }: EditorProps) {
  const shares = retirementSplits(plan)
  function control(
    label: string,
    key: 'jointPercentA' | 'spendingPercentA',
    split: readonly [number, number],
  ) {
    const names = b.names.map((name, i) => name + ' ' + split[i] + '%')
    return (
      <label className={u.field}>
        {label}
        <input
          type="range"
          className={s.split}
          style={{
            backgroundImage: `linear-gradient(to right, var(--a) ${split[0]}%, var(--b) ${split[0]}%)`,
          }}
          min={0}
          max={100}
          step={1}
          value={split[0]}
          aria-label={label}
          aria-valuetext={names.join(', ')}
          onChange={(e) =>
            update({ ...plan, retirement: { ...plan.retirement, [key]: Number(e.target.value) } })
          }
        />
        <span className={u.spread}>
          {plan.partners.map((p, i) => (
            <OwnerLabel key={p.id} owner={p.id} name={names[i]} />
          ))}
        </span>
      </label>
    )
  }
  return (
    <div className={cx(u.rule, u.tight)}>
      <div className={u.two}>
        {control('Joint account ownership', 'jointPercentA', shares.joint)}
        {control('Retirement spending', 'spendingPercentA', shares.spending)}
      </div>
      <small>
        These splits are saved with your retirement assumptions. Ownership applies to all joint balances
        and future joint deposits. Neither setting changes who funds a deposit.
      </small>
    </div>
  )
}

function PersonEstimate({
  plan,
  b,
  coast,
  baseline,
  index,
  estimates,
  showDelay,
}: Props & { index: number; estimates: Estimate[]; showDelay: boolean }) {
  const person = plan.partners[index]
  const shares = retirementSplits(plan)
  const H = coast.path.length - 1
  const originalH = baseline.path.length - 1
  const age = (v: Estimate) => {
    if (!shares.spending[index]) return 'No spending'
    if (v.readyMonth === null) return 'Not reached'
    return v.readyMonth === 0 ? 'Now' : duration(person.age! * 12 + v.readyMonth)
  }
  const name = b.names[index]
  const rows = (label: string, render: (v: Estimate, i: number) => React.ReactNode, style?: string) => (
    <tr className={style}>
      <td>{label}</td>
      {estimates.map((v, i) => (
        <td key={i}>{render(v, i)}</td>
      ))}
    </tr>
  )
  return (
    <section aria-label={name + ' independent retirement'} className={cx(u.tight, s.personal)}>
      <div className={u.spread}>
        <h3>
          <OwnerLabel owner={person.id} name={name} />
        </h3>
        <small>
          {shares.spending[index]}% of spending · {usd(estimates[0].spending)} / month today
        </small>
      </div>
      <div className={u.scroll}>
        <table className={cx(s.owners, estimates.length === 2 && s.compare)}>
          <thead>
            <tr>
              <th>Earliest retirement</th>
              <th>Current</th>
              {estimates.length === 2 && <th>Adjusted</th>}
            </tr>
          </thead>
          <tbody>
            {rows('Age', age, s.ageResult)}
            {showDelay &&
              rows('Access delay', (v) => {
                if (v.fundedMonth === null || v.fundedMonth === v.readyMonth) return '—'
                return v.readyMonth === null ? 'Past goal' : duration(v.readyMonth - v.fundedMonth)
              })}
            <tr>
              <th colSpan={1 + estimates.length}>
                {H === originalH
                  ? 'At the household goal ' + nominal(H) + ' · Target ' + usd(estimates[0].goal.target)
                  : 'At each plan’s retirement date'}
              </th>
            </tr>
            {H !== originalH && rows('Retirement', (_, i) => nominal(i ? H : originalH))}
            {H !== originalH && rows('Target', (v) => usd(v.goal.target))}
            {rows('Own accounts', (v) => usd(v.goal.own))}
            {rows(shares.joint[index] + '% of joint accounts', (v) => usd(v.goal.joint))}
            {rows('Total assets', (v) => (
              <strong>{usd(v.goal.total)}</strong>
            ))}
            {rows('Household share', (v, i) => {
              const total = (i ? coast : baseline).scenarios[i].atRetirement
              if (!total) return '—'
              const share = pct(v.goal.total / total)
              return (
                <>
                  {share}
                  <div className={s.bar} aria-hidden>
                    <i data-owner={person.id} style={{ width: share }} />
                  </div>
                </>
              )
            })}
          </tbody>
          <tfoot>
            {rows('Surplus or gap', (v) => {
              const gap = v.goal.total - v.goal.target
              return (
                <span className={gap >= 0 ? u.good : u.bad}>
                  {usd(Math.abs(gap))} {gap < 0 ? 'gap' : 'surplus'}
                </span>
              )
            })}
          </tfoot>
        </table>
      </div>
      {estimates[0].goal.hasUnknown && (
        <small className={u.warn}>
          Unclassified accounts count toward the final balance only. Choose their types in Edit accounts
          to include them in the age estimate.
        </small>
      )}
    </section>
  )
}

export function IndependentRetirement(props: Props) {
  const { plan, coast, changed, b } = props
  const [edit, setEdit] = useState(false)
  const shares = retirementSplits(plan)
  const current = props.baseline.independent(0)
  const adjusted = changed ? coast.independent(1) : null
  const showDelay = [...current, ...(adjusted ?? [])].some((v) => v.fundedMonth !== v.readyMonth)
  return (
    <section
      className={cx(u.panel, u.stack)}
      id="independent-retirement"
      aria-label="Independent retirement"
    >
      <div className={u.spread}>
        <h2>Independent retirement</h2>
        <div className={u.row}>
          {!edit && (
            <small>
              Joint accounts {shares.joint.join('/')} · Spending {shares.spending.join('/')}
            </small>
          )}
          <button className={u.mini} aria-expanded={edit} onClick={() => setEdit(!edit)}>
            <SlidersHorizontal size={15} /> {edit ? 'Done' : 'Edit splits'}
          </button>
        </div>
      </div>
      {edit && <Splits {...props} />}
      <p>
        Each partner covers their share of spending from their own accounts and their portion of joint
        assets at a {plan.retirement.withdrawal}% withdrawal rate. Balances are measured when both have
        retired in each plan, before withdrawals.
      </p>
      {changed && coast.remaining.some((amount) => amount < 0) && (
        <small className={u.warn}>
          Adjusted estimates assume you can cover the monthly cash shortfall.
        </small>
      )}
      <div className={cx(u.two, s.people)} aria-live="polite">
        {plan.partners.map((person, i) => (
          <PersonEstimate
            key={person.id}
            {...props}
            index={i}
            showDelay={showDelay}
            estimates={adjusted ? [current[i], adjusted[i]] : [current[i]]}
          />
        ))}
      </div>
      {showDelay && (
        <small>
          Access delay is the extra time between reaching the spending target and having enough money
          available to start withdrawals. It’s included in the retirement age.
        </small>
      )}
      <details>
        <summary>How the estimates work</summary>
        <div className={u.tight}>
          <p>
            We check each month through the household goal. Each person must cover their
            inflation-adjusted spending and have enough accessible money until restricted accounts open.
            “Not reached” means those conditions weren’t met by the goal.
          </p>
          <p>
            We use the same account ages as Account access, including the younger partner’s age for joint
            accounts. The access check uses {plan.retirement.growth}% annual growth and assumes
            withdrawals start immediately.
          </p>
          <p>
            Each estimate assumes both partners follow their contribution schedules until the month
            tested. It doesn’t model one partner retiring and changing the other’s deposits. Final
            balances use the same household date for {b.names.join(' and ')}, before withdrawals, so both
            shares add up to the household portfolio.
          </p>
        </div>
      </details>
    </section>
  )
}
