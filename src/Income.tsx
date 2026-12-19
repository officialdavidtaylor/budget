import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { budget } from './budget'
import type { EditorProps } from './Monthly'
import type { Person, Plan, Entry } from './model'
import { labels } from './model'
import { additionsLimit, employeeLimit, rules } from './pay'
import type { Income as Pay } from './pay'
import { pct, usd } from './money'
import { Avatar, cx, Line, Money, Num, Select, u } from './ui'
import type { Page } from './ui'
import { SplitDetails } from './Overview'

const deductions = [
  ['insurance', 'Pre-tax insurance'],
  ['other', 'After-tax deductions'],
  ['traditional', 'Traditional 401(k)'],
  ['roth', 'Roth 401(k)'],
  ['hsa', 'Payroll HSA'],
  ['employerHsa', 'Employer HSA'],
] as const
const taxNames = {
  federal: 'Federal income tax',
  california: 'California income tax',
  surtax: 'California surtax',
  social: 'Social Security',
  medicare: 'Medicare',
  additional: 'Additional Medicare',
  sdi: 'California SDI',
}
type Props = EditorProps & { go: (page: Page) => void }
export function Household({ plan, update, go }: Props) {
  return (
    <>
      <div className={u.two}>
        {plan.partners.map((p, i) => {
          const patch = (v: Partial<Person>) => {
            const partners = structuredClone(plan.partners)
            partners[i] = { ...p, ...v }
            update({ ...plan, partners })
          }
          return (
            <section className={cx(u.panel, u.stack)} key={i}>
              <div className={u.row}>
                <Avatar i={i} name={p.name || p.id} />
                <h2>Partner {p.id.toUpperCase()}</h2>
              </div>
              <label className={u.field}>
                Display name
                <input
                  value={p.name}
                  maxLength={64}
                  placeholder={i ? 'Sam' : 'Alex'}
                  onChange={(e) => patch({ name: e.target.value })}
                />
              </label>
              <Num label="Current age" value={p.age} change={(age) => patch({ age })} />
            </section>
          )
        })}
      </div>
      <section className={cx(u.panel, u.stack)}>
        <h2>2026 tax assumptions</h2>
        <Select
          label="Filing status"
          value={plan.joint ? 'joint' : 'single'}
          options={{ joint: 'Married filing jointly', single: 'Two single filers' }}
          change={(value) => update({ ...plan, joint: value === 'joint' })}
        />
        <label className={u.check}>
          <input
            type="checkbox"
            checked={plan.resident}
            onChange={(e) => update({ ...plan, resident: e.target.checked })}
          />
          Both partners are full-year California residents
        </label>
        {!plan.resident && (
          <p className={u.warn}>Estimates are only available for full-year California residents.</p>
        )}
        <p>
          Designed for W-2 income. Anyone using this browser profile can open your plan. Clearing site
          data may erase it. Download a backup before changing devices.
        </p>
        <div className={u.actions}>
          <button className={u.primary} onClick={() => go('Income')}>
            Continue to income <ArrowRight size={16} />
          </button>
        </div>
      </section>
    </>
  )
}
function Detail({ pay }: { pay: Pay }) {
  return (
    <details className={u.rule}>
      <summary>Gross to net · Annual estimate</summary>
      <div className={u.tight}>
        <Line label="Gross pay" value={usd(pay.gross)} />
        <Line label="Federal wages" value={usd(pay.federal)} />
        <Line label="California wages" value={usd(pay.california)} />
        <Line label="FICA and SDI wages" value={usd(pay.fica)} />
        {Object.entries(pay.taxes).map(([key, v]) => (
          <Line key={key} label={taxNames[key as keyof typeof taxNames]} value={usd(v)} />
        ))}
        <Line label="Total taxes" value={usd(pay.totalTax)} />
        {deductions
          .filter(([key]) => key !== 'employerHsa')
          .map(([key, label]) => (
            <Line key={key} label={label} value={usd(pay[key])} />
          ))}
        <Line label="Annual take-home pay" value={usd(pay.takeHome)} />
      </div>
    </details>
  )
}
function Job({
  p,
  i,
  pay,
  patch,
}: {
  p: Person
  i: number
  pay: Pay
  patch: (v: Partial<Person>) => void
}) {
  const name = p.name.trim() || 'Partner ' + p.id.toUpperCase()
  return (
    <section className={cx(u.panel, u.stack)} aria-label={name + ' income'}>
      <div className={u.spread}>
        <div className={u.row}>
          <Avatar i={i} name={name} />
          <h2>{name}</h2>
        </div>
        <small>
          Monthly take-home　
          <strong className={u.good}>
            {usd(p.job !== 'none' && p.payCents === null ? null : pay.cash)}
          </strong>
        </small>
      </div>
      <Select
        label="Pay type"
        value={p.job}
        options={{ salary: 'Annual salary', hourly: 'Hourly wages', none: 'No income' }}
        change={(job) => patch({ job })}
      />
      {p.job !== 'none' && (
        <>
          <div className={u.fields}>
            <Money
              label={p.job === 'salary' ? 'Annual salary' : 'Hourly wage'}
              value={p.payCents}
              change={(payCents) => patch({ payCents })}
              placeholder="Required"
            />
            <Select
              label="Paychecks per year"
              value={String(p.checks)}
              options={{
                12: '12 · Monthly',
                24: '24 · Twice monthly',
                26: '26 · Biweekly',
                52: '52 · Weekly',
              }}
              change={(v) => patch({ checks: +v as Person['checks'] })}
            />
            {p.job === 'hourly' && (
              <>
                <Num
                  label="Hours per week"
                  value={p.hours}
                  change={(hours) => patch({ hours })}
                  min={0.01}
                  max={168}
                  decimal
                />
                <Num
                  label="Paid weeks per year"
                  value={p.weeks}
                  change={(weeks) => patch({ weeks })}
                  min={0.01}
                  max={52}
                  decimal
                />
              </>
            )}
          </div>
          <Line label="Annual gross" value={usd(p.payCents == null ? null : pay.gross)} />
          <h3 className={u.rule}>Benefits & contributions</h3>
          {deductions.map(([key, label]) => {
            const entry = p[key]
            const change = (v: Partial<Entry>) => patch({ [key]: { ...entry, ...v } })
            const allowPercent = key === 'hsa' || key === 'traditional' || key === 'roth'
            return (
              <div key={key} className={u.tight}>
                <div className={u.fields}>
                  {entry.method === 'percent' ? (
                    <Num
                      label={label}
                      min={0}
                      max={100}
                      value={entry.percent}
                      change={(percent) => change({ percent })}
                      decimal
                    />
                  ) : (
                    <Money
                      key={entry.method}
                      label={label}
                      value={entry.amountCents}
                      change={(amountCents) => change({ amountCents })}
                    />
                  )}
                  <Select
                    label="Entry method"
                    value={entry.method}
                    options={
                      {
                        annual: 'Per year',
                        check: 'Per paycheck',
                        ...(allowPercent ? { percent: '% of gross' } : {}),
                      } as Record<Entry['method'], string>
                    }
                    change={(method) => change({ method, amountCents: null, percent: null })}
                  />
                </div>
                {entry.method !== 'annual' && <small>{usd(pay[key])} annually</small>}
              </div>
            )
          })}
          <label className={u.check}>
            <input
              type="checkbox"
              checked={p.familyHsa}
              onChange={(e) => patch({ familyHsa: e.target.checked })}
            />
            Family HSA coverage
          </label>
          <h3 className={u.rule}>Employer 401(k) match</h3>
          <div className={u.fields}>
            <Num
              label="Match rate (%)"
              value={p.matchRate}
              change={(matchRate) => patch({ matchRate })}
              decimal
              max={1000}
              placeholder="0"
            />
            <Num
              label="Up to (% of pay)"
              value={p.ceiling}
              change={(ceiling) => patch({ ceiling })}
              decimal
              max={100}
              placeholder="0"
            />
          </div>
          <small>
            A 50% match on the first 5% of {usd(10000000)} pays {usd(250000)} on {usd(600000)}{' '}
            contributed.
          </small>
          <Line label="Monthly employer match" value={usd(pay.matchMonthly)} />
          {pay.warnings.map((w) => (
            <div className={u.warn} key={w}>
              {w}
            </div>
          ))}
          <Detail pay={pay} />
        </>
      )}
    </section>
  )
}
function RuleDetails({ plan }: { plan: Plan }) {
  const r = rules(plan.joint)
  return (
    <details className={u.panel}>
      <summary>2026 tax rules, assumptions & sources</summary>
      <div className={u.stack}>
        <p>
          California W-2 planning estimates use marginal schedules and standard deductions. Actual
          withholding can differ. Federal wages exclude qualifying premiums, payroll HSA and traditional
          401(k). State wages retain employee HSA and include employer HSA. FICA and modeled SDI wages
          exclude premiums and payroll HSA. Roth savings do not reduce wages. Joint taxes are allocated
          by wage base.
        </p>
        <div className={u.two}>
          {[r.federal, r.california].map((rule, i) => (
            <div key={i} className={u.tight}>
              <h3>{i ? 'California' : 'Federal'}</h3>
              <Line label="Standard deduction" value={usd(rule.deduction * 100)} />
              <table>
                <thead>
                  <tr>
                    <th>Taxable income over</th>
                    <th>Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {rule.limits.map((low, j) => (
                    <tr key={low}>
                      <td>{usd(low * 100)}</td>
                      <td>{rule.rates[j].toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
        <p>
          California credit {usd(r.credit * 100)}. State surtax of 1% over {usd(100000000)} of taxable
          income. Social Security at 6.2% up to {usd(18450000)} per person, Medicare at 1.45%, additional
          Medicare at 0.9% over {usd(r.additional * 100)}, SDI at 1.3%.
        </p>
        <p>
          Base 401(k) deferrals up to {usd(employeeLimit)}, total additions up to the lesser of pay or{' '}
          {usd(additionsLimit)}. HSA limits are {usd(440000)} for self-only and {usd(875000)} for family.
          This model excludes catch-up and eligibility rules, multi-tier matches, self-employment,
          itemized deductions, dependents, credit phaseouts, age adjustments and non-wage income.
        </p>
        <div className={u.row}>
          {Object.entries({
            'Federal schedules': 'www.irs.gov/pub/irs-drop/rp-25-32.pdf',
            Payroll: 'www.irs.gov/publications/p15',
            'Additional Medicare': 'www.irs.gov/taxtopics/tc560',
            'FTB schedules': 'www.ftb.ca.gov/forms/2026/2026-540-tax-rate-schedules.pdf',
            'CA credits': 'www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html',
            SDI: 'edd.ca.gov/en/payroll_taxes/rates_and_withholding/',
            HSA: 'www.irs.gov/irb/2025-21_IRB',
            '401(k)':
              'www.irs.gov/retirement-plans/plan-participant-employee/retirement-topics-401k-and-profit-sharing-plan-contribution-limits',
          }).map(([label, url]) => (
            <a href={'https://' + url} target="_blank" rel="noreferrer" key={label}>
              {label}
            </a>
          ))}
        </div>
      </div>
    </details>
  )
}
export function Income({
  plan,
  b,
  update,
  go,
  editing,
  applied,
}: Props & { editing: () => void; applied: (page: Page) => void }) {
  const [draft, setDraft] = useState(plan)
  const names = labels(draft)
  let preview
  let overflow = false
  try {
    preview = budget(draft)
  } catch {
    overflow = true
    preview = b
  }
  return (
    <>
      <div className={u.spread}>
        <p>
          2026 California W-2 estimates · {plan.joint ? 'Married filing jointly' : 'Two single filers'}
        </p>
        <button className={u.link} onClick={() => go('Household')}>
          Household settings <ArrowRight size={15} />
        </button>
      </div>
      <div className={u.two}>
        {draft.partners.map((p, i) => (
          <Job
            key={i}
            i={i}
            p={p}
            pay={preview.pay[i]}
            patch={(v) => {
              const partners = structuredClone(draft.partners)
              partners[i] = { ...p, ...v }
              editing()
              setDraft({ ...draft, partners })
            }}
          />
        ))}
      </div>
      <section id="impact" className={cx(u.panel, u.stack)}>
        <h2>Monthly impact</h2>
        {overflow && (
          <p role="alert" className={u.warn}>
            The amounts are too large to calculate. The figures below show your original plan. Reduce the
            amounts before applying.
          </p>
        )}
        <div className={u.scroll}>
          <table>
            <thead>
              <tr>
                <th>Partner</th>
                <th>Take-home</th>
                <th>Expense share</th>
                <th>Slosh</th>
              </tr>
            </thead>
            <tbody>
              {names.map((name, i) => (
                <tr key={i}>
                  <td>{name}</td>
                  {[b, preview]
                    .map((v) => [
                      v.ready ? usd(v.cash[i]) : '—',
                      v.ready ? pct(v.shares[i]) : '—',
                      v.ready ? usd(v.slosh[i]) : '—',
                    ])
                    .reduce((old, next) => old.map((v, j) => v + ' → ' + next[j]))
                    .map((text, j) => (
                      <td key={j}>{text}</td>
                    ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {preview.ready ? (
          <details>
            <summary>How the split works</summary>
            <SplitDetails b={preview} />
          </details>
        ) : (
          <div className={u.warn}>{preview.errors.join(' ')}</div>
        )}
        <div className={u.spread}>
          <small>
            {draft === plan
              ? 'Changes are previewed before you apply them.'
              : 'Apply your changes to update both partners’ shares.'}
          </small>
          <button
            className={u.primary}
            disabled={overflow}
            onClick={() => {
              const invalid = document.querySelector<HTMLInputElement>('main input[aria-invalid="true"]')
              if (invalid) {
                invalid.focus()
                return
              }
              update(draft)
              applied(preview.ready ? 'Monthly plan' : 'Household')
            }}
          >
            Apply income <ArrowRight size={16} />
          </button>
        </div>
      </section>
      <RuleDetails plan={draft} />
    </>
  )
}
