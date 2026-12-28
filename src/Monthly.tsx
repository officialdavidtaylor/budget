import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronRight, FolderCog, Plus, Trash2 } from 'lucide-react'
import { budget, line } from './budget'
import type { Budget } from './budget'
import { accountTypes, investmentOwner, newId, ownerNames, splitNames } from './model'
import type { Category, Expense, Plan } from './model'
import { funding, pct, usd } from './money'
import { cx, Line, Modal, Money, Select, u } from './ui'
import { GroupIcon } from './Overview'
import s from './Monthly.module.css'
export type EditorProps = { plan: Plan; b: Budget; update: (plan: Plan) => void }
export function newRow(categoryId: string): Expense {
  return {
    id: newId(),
    name: '',
    amountCents: null,
    cadence: 'monthly',
    split: 'proportional',
    starter: false,
    categoryId,
  }
}
export function EditRow({
  plan,
  b,
  update,
  item,
  close,
}: { item: Expense; close: () => void } & EditorProps) {
  const [row, setRow] = useState(item)
  const [confirm, setConfirm] = useState(false)
  const [overflow, setOverflow] = useState(false)
  const patch = (v: Partial<Expense>) => setRow({ ...row, ...v })
  const existing = plan.expenses.some((r) => r.id === item.id)
  const current = b.groups.flatMap((g) => g.rows).find((r) => r.id === item.id)
  const investing = b.groups.find((g) => g.id === row.categoryId)?.invest
  // Keep the inferred owner on older investments when only the funding split changes.
  const owner = row.owner ?? investmentOwner(b.investmentRows.some((v) => v.id === item.id) ? item : row)
  const valid = row.amountCents !== null && !!row.name.trim()
  const tooLarge = row.cadence === 'annual' && !Number.isSafeInteger(funding(row.amountCents ?? 0) * 12)
  const next = b.ready && row.amountCents !== null && !tooLarge ? line(row, b.basis) : null
  const apply = (remove: boolean) => {
    const saved = { ...row, starter: false, name: row.name.trim() }
    if (investing) saved.owner = owner
    const expenses = remove
      ? plan.expenses.filter((e) => e.id !== item.id)
      : existing
        ? plan.expenses.map((e) => (e.id === item.id ? saved : e))
        : [...plan.expenses, saved]
    try {
      budget({ ...plan, expenses })
    } catch {
      setOverflow(true)
      return
    }
    update({ ...plan, expenses })
    close()
  }
  return (
    <Modal title={existing ? 'Edit item' : 'Add item'} close={close}>
      {confirm ? (
        <>
          <p>Remove {item.name} from your plan?</p>
          <div className={u.actions}>
            <button className={u.button} onClick={() => setConfirm(false)}>
              Cancel
            </button>
            <button className={u.danger} onClick={() => apply(true)}>
              Remove item
            </button>
          </div>
        </>
      ) : (
        <>
          <label className={u.field}>
            Item name
            <input
              maxLength={64}
              autoFocus={!existing}
              value={row.name}
              onChange={(e) => patch({ name: e.target.value })}
              placeholder="e.g. Rent"
            />
          </label>
          <div className={u.fields}>
            <Money
              label="Amount"
              value={row.amountCents}
              change={(amountCents) => patch({ amountCents })}
            />
            <Select
              label="Frequency"
              value={row.cadence}
              options={{ monthly: 'Monthly', annual: 'Annual' }}
              change={(cadence) => patch({ cadence })}
            />
            <Select
              label="Category"
              value={row.categoryId}
              options={Object.fromEntries(b.groups.map((g) => [g.id, g.name]))}
              change={(categoryId) => patch({ categoryId })}
            />
            <Select
              label="Split"
              value={row.split}
              options={splitNames(plan)}
              change={(split) => patch({ split })}
            />
            {investing && (
              <>
                <Select
                  label="Account type"
                  value={row.accountType ?? 'brokerage'}
                  options={accountTypes}
                  change={(accountType) => patch({ accountType })}
                />
                <Select
                  label="Account owner"
                  value={owner}
                  options={ownerNames(b.names)}
                  change={(owner) => patch({ owner })}
                />
              </>
            )}
          </div>
          {investing && <small>The split determines who pays. The owner receives the investment.</small>}
          {(tooLarge || overflow) && (
            <p className={u.bad}>This amount puts your plan outside the supported range.</p>
          )}
          {next ? (
            <div className={cx(u.notice, u.tight)}>
              <Line label="Monthly total" value={usd(next.amount)} />
              {row.cadence === 'annual' && (
                <small>
                  {usd(row.amountCents)} per year plus {usd(next.cushion)} from rounding up monthly
                  deposits.
                </small>
              )}
              <table>
                <thead>
                  <tr>
                    <th>Partner</th>
                    <th>Share</th>
                    <th>Slosh after edit</th>
                  </tr>
                </thead>
                <tbody>
                  {b.names.map((name, i) => {
                    const after = b.slosh[i] + (current?.parts[i] ?? 0) - next.parts[i]
                    return (
                      <tr key={i}>
                        <td>{name}</td>
                        <td>{usd(next.parts[i])}</td>
                        <td className={after < 0 ? u.bad : u.good}>
                          {Number.isSafeInteger(after) ? usd(after) : 'Out of range'}
                          {after < 0 ? ' short' : ''}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <small>
              {b.ready
                ? 'Enter an amount to preview both shares.'
                : 'Complete your income to see both shares.'}
            </small>
          )}
          <div className={u.spread}>
            {existing ? (
              <button
                className={cx(u.icon, u.bad)}
                aria-label="Delete item"
                onClick={() => setConfirm(true)}
              >
                <Trash2 size={18} />
              </button>
            ) : (
              <span />
            )}
            <div className={u.row}>
              <button className={u.button} onClick={close}>
                Cancel
              </button>
              <button className={u.primary} disabled={!valid || tooLarge} onClick={() => apply(false)}>
                {existing ? 'Save changes' : 'Add item'}
              </button>
            </div>
          </div>
        </>
      )}
    </Modal>
  )
}
function Categories({ plan, b, update, close }: EditorProps & { close: () => void }) {
  const [selected, select] = useState<Category | null>(null)
  const [moveTo, setMoveTo] = useState('')
  const list = plan.categories
  const move = (c: Category, step: number) => {
    const next = list.slice()
    const i = list.indexOf(c)
    next.splice(i, 1)
    next.splice(i + step, 0, c)
    update({ ...plan, categories: next })
  }
  if (!selected)
    return (
      <Modal title="Manage categories" close={close}>
        <div className={u.tight}>
          {list.map((c, i) => (
            <div className={u.spread} key={c.id}>
              <button
                className={s.catName}
                onClick={() => {
                  select(c)
                  setMoveTo('')
                }}
              >
                <GroupIcon color={c.color} />
                {c.name}
                {c.archived ? ' (archived)' : ''}
                <ChevronRight size={15} />
              </button>
              <div>
                <button
                  className={u.icon}
                  disabled={i === 0}
                  aria-label={'Move ' + c.name + ' up'}
                  onClick={() => move(c, -1)}
                >
                  <ArrowUp size={16} />
                </button>
                <button
                  className={u.icon}
                  disabled={i === list.length - 1}
                  aria-label={'Move ' + c.name + ' down'}
                  onClick={() => move(c, 1)}
                >
                  <ArrowDown size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
        <button
          className={u.button}
          onClick={() =>
            select({
              id: newId(),
              name: '',
              invest: false,
              archived: false,
              color: 9 + (list.length % 3),
            })
          }
        >
          <Plus size={17} /> Add category
        </button>
      </Modal>
    )
  const orig = list.find((c) => c.id === selected.id)
  const duplicate = list.some(
    (c) => c.id !== selected.id && c.name.toLowerCase() === selected.name.trim().toLowerCase(),
  )
  const used = plan.expenses.some((e) => e.categoryId === selected.id)
  const amount = b.groups.find((g) => g.id === selected.id)?.amount ?? 0
  const save = (archive = false) => {
    const revised = { ...selected, name: selected.name.trim(), archived: archive }
    const categories = orig ? list.map((c) => (c.id === selected.id ? revised : c)) : [...list, revised]
    const expenses = plan.expenses.map((r) =>
      archive && r.categoryId === selected.id ? { ...r, categoryId: moveTo } : r,
    )
    update({ ...plan, categories, expenses })
    select(null)
  }
  return (
    <Modal title={orig ? 'Edit category' : 'Add category'} close={() => select(null)}>
      <label className={u.field}>
        Name
        <input
          value={selected.name}
          maxLength={64}
          onChange={(e) => select({ ...selected, name: e.target.value })}
        />
      </label>
      {duplicate && <small className={u.bad}>This category name is already in use.</small>}
      <label className={u.check}>
        <input
          type="checkbox"
          checked={selected.invest}
          onChange={(e) => select({ ...selected, invest: e.target.checked })}
        />
        Count toward retirement
      </label>
      {orig?.invest !== selected.invest && (
        <p>
          {usd(amount)} per month will {selected.invest ? 'enter' : 'leave'} the retirement projection.
        </p>
      )}
      <button className={u.primary} disabled={duplicate || !selected.name.trim()} onClick={() => save()}>
        {orig?.archived ? 'Restore category' : 'Save category'}
      </button>
      {orig && !orig.archived && b.groups.length > 1 && (
        <details className={u.rule}>
          <summary>Archive category</summary>
          <div className={u.tight}>
            {used && (
              <Select
                label="Move all items first"
                value={moveTo}
                options={{
                  '': 'Select category',
                  ...Object.fromEntries(
                    b.groups.filter((c) => c.id !== orig.id).map((c) => [c.id, c.name]),
                  ),
                }}
                change={setMoveTo}
              />
            )}
            {moveTo && orig.invest !== list.find((c) => c.id === moveTo)?.invest && (
              <p>
                {usd(amount)} per month will {orig.invest ? 'leave' : 'enter'} the retirement projection.
              </p>
            )}
            <button
              className={u.danger}
              disabled={duplicate || !selected.name.trim() || (used && !moveTo)}
              onClick={() => save(true)}
            >
              Archive category
            </button>
          </div>
        </details>
      )}
    </Modal>
  )
}
export function Monthly(props: EditorProps & { edit: (r: Expense) => void }) {
  const { plan, b, edit } = props
  const [manage, setManage] = useState(false)
  const [filter, setFilter] = useState('-1')
  return (
    <>
      <div className={cx(u.flat, s.stick)}>
        {b.names.map((name, i) => (
          <div key={i}>
            <small>{name} · Slosh</small>
            <strong className={b.slosh[i] < 0 ? u.bad : u.good}>
              {usd(b.ready ? b.slosh[i] : null)}
            </strong>
          </div>
        ))}
        <div className={s.buttons}>
          <button className={u.button} onClick={() => setManage(true)}>
            <FolderCog size={16} /> Categories
          </button>
          <button className={u.primary} onClick={() => edit(newRow(b.groups[0].id))}>
            <Plus size={17} /> Add item
          </button>
        </div>
      </div>
      <div className={u.spread}>
        <p>Choose an item to edit its amount and split. Blank starter items have no cost.</p>
        <select
          className={s.filter}
          aria-label="Show costs for"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="-1">All items</option>
          {b.names.map((n, i) => (
            <option key={i} value={i}>
              {n}
            </option>
          ))}
        </select>
      </div>
      {b.groups.map((g) => {
        const rows = plan.expenses.filter(
          (e) =>
            e.categoryId === g.id &&
            (filter === '-1' || g.rows.some((r) => r.id === e.id && r.parts[+filter] > 0)),
        )
        if (!rows.length && filter !== '-1') return null
        return (
          <section key={g.id} className={cx(u.flat, s.group)}>
            <div className={u.spread}>
              <div className={u.row}>
                <GroupIcon color={g.color} />
                <h3>{g.name}</h3>
                <small>{usd(g.amount)}/mo</small>
              </div>
              <button
                className={u.icon}
                onClick={() => edit(newRow(g.id))}
                aria-label={'Add item to ' + g.name}
              >
                <Plus size={18} />
              </button>
            </div>
            {rows.map((e) => {
              const item = g.rows.find((r) => r.id === e.id)
              return (
                <button key={e.id} className={s.expense} onClick={() => edit(e)}>
                  <span>
                    {e.name}
                    <small>
                      {splitNames(plan)[e.split]}
                      {b.ready && e.split === 'proportional'
                        ? ' · ' + b.shares.map(pct).join(' / ')
                        : ''}
                    </small>
                  </span>
                  <span>
                    {e.amountCents == null ? 'Set amount' : usd(e.amountCents)}
                    <small>{e.cadence === 'annual' ? 'Annual' : 'Monthly'}</small>
                  </span>
                  {b.names.map((n, i) => (
                    <span key={i}>
                      {usd(b.ready ? item?.parts[i] : null)}
                      <small>{n} / mo</small>
                    </span>
                  ))}
                  <ChevronRight size={16} />
                </button>
              )
            })}
          </section>
        )
      })}
      {manage && <Categories {...props} close={() => setManage(false)} />}
    </>
  )
}
