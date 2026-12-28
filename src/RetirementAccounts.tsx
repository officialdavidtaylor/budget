import { Fragment, useState } from 'react'
import { ChevronRight, Pencil, Plus, SlidersHorizontal, Trash2 } from 'lucide-react'
import { accountTypes, investmentOwner, newId, ownerNames } from './model'
import type { Balance, Expense, Owner, Person } from './model'
import type { EditorProps } from './Monthly'
import { currentAccounts } from './contributions'
import { pct, sum, usd } from './money'
import { cx, Money, Num, Select, u } from './ui'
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
          <div className={cx(u.fields, s.rates)}>
            <Num
              label="Inflation (%)"
              decimal
              min={-99.999999}
              max={1000}
              value={r.inflation}
              change={(inflation) => set({ inflation })}
            />
            <Num
              label="Withdrawal rate (%)"
              decimal
              min={0.000001}
              max={4}
              value={r.withdrawal}
              change={(withdrawal) => set({ withdrawal })}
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
              label="Post-retirement return (%)"
              decimal
              min={-99.999999}
              max={1000}
              placeholder="Same rates"
              value={r.postRetirementGrowth ?? null}
              change={(postRetirementGrowth) => set({ postRetirementGrowth })}
            />
          </div>
          <small>
            The post-retirement rate applies to all accounts once you both retire. Leave it blank to keep
            each account’s annual return.
          </small>
          <label className={u.check}>
            <input
              type="checkbox"
              checked={r.includeHsa}
              onChange={(e) => set({ includeHsa: e.target.checked })}
            />
            Include future payroll HSA savings
          </label>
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
                    label="Contribute until"
                    placeholder={String(p.retire ?? '')}
                    hint="Leave blank to contribute until retirement. Enter an earlier age to stop your share of deposits and employer contributions sooner."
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
                  p.age > p.retire ||
                  (p.stop != null && (p.age > p.stop || p.stop > p.retire))) && (
                  <small className={u.bad}>
                    Choose an end age from your current age through retirement.
                  </small>
                )}
              </div>
            )
          })}
        </div>
      </div>
      <small>
        Include taxes and healthcare in spending and subtract other reliable income. Leave “Contribute
        until” blank to save until retirement.
      </small>
    </div>
  )
}

function EditAccounts({ plan, b, update }: EditorProps) {
  return (
    <div className={u.tight}>
      <div className={cx(u.spread, u.rule)}>
        <h3>Current balances</h3>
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
              options={ownerNames(b.names)}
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
              placeholder={String(plan.retirement.growth ?? '')}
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
      <small>
        Enter joint balances once. Leave the return blank to use the annual return in assumptions.
      </small>
      {b.investmentRows.length > 0 && (
        <>
          <h3 className={u.rule}>Monthly plan investments</h3>
          <small>
            Choose where each deposit goes. Change who pays and how much in Monthly plan. Payroll
            contributions follow the employee.
          </small>
          {b.investmentRows.map((item) => {
            const change = (patch: Partial<Expense>) =>
              update({
                ...plan,
                expenses: plan.expenses.map((e) => (e.id === item.id ? { ...e, ...patch } : e)),
              })
            return (
              <div key={item.id} className={s.investment}>
                <div>
                  <strong>{item.name}</strong>
                  <p>{usd(item.amount)} / month</p>
                </div>
                <Select
                  label="Investment type"
                  value={item.accountType ?? 'brokerage'}
                  options={accountTypes}
                  change={(accountType) => change({ accountType })}
                />
                <Select
                  label="Account owner"
                  value={investmentOwner(item)}
                  options={ownerNames(b.names)}
                  change={(owner) => change({ owner })}
                />
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}

export function OwnerLabel({ owner, name }: { owner: Owner; name: string }) {
  return (
    <span className={s.owner}>
      <i data-owner={owner} />
      {name}
    </span>
  )
}

function Overview({ plan, b }: EditorProps) {
  const [expanded, setExpanded] = useState<Owner[]>([])
  const names = ownerNames(b.names)
  let accounts
  try {
    accounts = currentAccounts(plan, b)
  } catch {
    return (
      <p className={u.warn}>
        Account totals exceed the supported range. Reduce a balance or monthly deposit.
      </p>
    )
  }
  const { balance, monthly, rows } = accounts
  return (
    <div className={s.current}>
      <div className={s.summary}>
        <span className={u.muted}>Monthly contributions</span>
        <div className={u.value}>{usd(monthly)}</div>
        <div className={s.bar} aria-hidden>
          {rows.map((r) => (
            <i key={r.owner} data-owner={r.owner} style={{ flex: r.monthly ?? 0 }} />
          ))}
        </div>
        <div className={u.spread}>
          <span className={u.muted}>Balance today</span>
          <strong>{usd(balance)}</strong>
        </div>
      </div>
      <div className={u.scroll}>
        <table className={s.owners} aria-label="Current contributions by account owner">
          <thead>
            <tr>
              <th>Account owner</th>
              <th>Balance</th>
              <th>Per month</th>
              <th>Share</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const { owner, holdings, deposits } = row
              const open = expanded.includes(owner)
              const label = <OwnerLabel owner={owner} name={names[owner]} />
              return (
                <Fragment key={owner}>
                  <tr>
                    <td>
                      {holdings.length || deposits.length ? (
                        <button
                          aria-expanded={open}
                          onClick={() =>
                            setExpanded(
                              open ? expanded.filter((v) => v !== owner) : [...expanded, owner],
                            )
                          }
                        >
                          {label}
                          <ChevronRight size={14} />
                        </button>
                      ) : (
                        label
                      )}
                    </td>
                    <td>{usd(row.balance)}</td>
                    <td>{usd(row.monthly)}</td>
                    <td>{monthly ? pct(row.monthly! / monthly) : '—'}</td>
                  </tr>
                  {open &&
                    holdings.map((v) => (
                      <tr key={'holding-' + v.id} className={s.source}>
                        <td>
                          {v.name || 'Investments'}{' '}
                          <small>{v.accountType ? accountTypes[v.accountType] : 'Unclassified'}</small>
                        </td>
                        <td>{usd(v.amountCents)}</td>
                        <td colSpan={2} />
                      </tr>
                    ))}
                  {open &&
                    deposits.map((v, i) => (
                      <tr key={i} className={s.source}>
                        <td colSpan={2}>{v.name}</td>
                        <td>{usd(monthly == null ? null : sum(...v.parts))}</td>
                        <td>{monthly ? pct(sum(...v.parts) / monthly) : '—'}</td>
                      </tr>
                    ))}
                </Fragment>
              )
            })}
          </tbody>
        </table>
        <small>Share of monthly deposits, including employer contributions, by receiving account.</small>
      </div>
    </div>
  )
}

export function Accounts(props: EditorProps) {
  const { plan } = props
  const [editing, setEditing] = useState<'accounts' | 'assumptions' | null>(
    plan.balances.some((v) => v.amountCents == null)
      ? 'accounts'
      : !plan.retirement.spendCents
        ? 'assumptions'
        : null,
  )
  return (
    <section className={cx(u.panel, u.stack)} aria-label="Current plan">
      <div className={u.spread}>
        <h2>Current plan</h2>
        <div className={u.row}>
          <button
            className={u.mini}
            aria-expanded={editing === 'accounts'}
            onClick={() => setEditing(editing === 'accounts' ? null : 'accounts')}
          >
            <Pencil size={14} /> Edit accounts
          </button>
          <button
            className={u.mini}
            aria-expanded={editing === 'assumptions'}
            onClick={() => setEditing(editing === 'assumptions' ? null : 'assumptions')}
          >
            <SlidersHorizontal size={15} /> Assumptions
          </button>
        </div>
      </div>
      <Overview {...props} />
      {editing === 'accounts' && <EditAccounts {...props} />}
      {editing === 'assumptions' && (
        <div className={cx(u.rule, u.stack)}>
          <h3>Retirement assumptions</h3>
          <Assumptions {...props} />
        </div>
      )}
      {editing && (
        <div className={u.actions}>
          <button className={u.button} onClick={() => setEditing(null)}>
            Done
          </button>
        </div>
      )}
    </section>
  )
}
