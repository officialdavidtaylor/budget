import { Fragment, useState } from 'react'
import {
  ArrowUpRight,
  Banknote,
  Car,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Coins,
  CreditCard,
  Ellipsis,
  House,
  Landmark,
  ListFilter,
  Pencil,
  Plane,
  PiggyBank,
  ReceiptText,
  ShoppingCart,
  Utensils,
  Wallet,
  WalletCards,
} from 'lucide-react'
import { cx, Line, Modal, u } from './ui'
import type { Page } from './ui'
import { pct, usd, weight } from './money'
import { splitNames } from './model'
import type { Expense, Plan } from './model'
import type { Budget } from './budget'
import { project } from './projection'
import s from './Overview.module.css'

const icons = [
  House,
  Car,
  ShoppingCart,
  Utensils,
  Plane,
  ChartNoAxesCombined,
  PiggyBank,
  CreditCard,
  Ellipsis,
]
export const tint = (color: number) => (color === -1 ? 'var(--slosh)' : 'var(--swatch' + color + ')')
export function GroupIcon({ color }: { color: number }) {
  const Icon = icons[color] ?? Coins
  return (
    <span className={s.groupIcon} style={{ color: tint(color) }}>
      <Icon size={17} />
    </span>
  )
}
function Waves({ index }: { index: number }) {
  return (
    <svg
      viewBox="0 0 330 170"
      preserveAspectRatio="none"
      className={s.waves}
      aria-hidden="true"
      fill="none"
    >
      {Array.from({ length: 26 }, (_, i) => {
        const y = i * 3.2
        const d = [
          'M-5 ' +
            (127 + y) +
            ' C 93 ' +
            (131 + y) +
            ' 101 ' +
            (25 + y * 1.8) +
            ' 197 ' +
            (64 + y) +
            ' S 291 ' +
            (74 - y * 0.43) +
            ' 357 ' +
            (-48 + y * 0.73),
          'M-5 ' +
            (145 + y * 0.5) +
            ' C 120 ' +
            (168 - y * 0.55) +
            ' 120 ' +
            (15 + y * 1.6) +
            ' 210 ' +
            (64 + y) +
            ' S 300 ' +
            (87 + y * 0.25) +
            ' 352 ' +
            (2 - y * 0.43),
          'M-5 ' +
            (111 + y) +
            ' C 60 ' +
            (154 + y) +
            ' 116 ' +
            (149 - y * 0.98) +
            ' 181 ' +
            (77 + y * 0.87) +
            ' S 289 ' +
            (52 + y * 1.25) +
            ' 351 ' +
            (-5 + y * 0.15),
        ][index]
        return <path key={i} d={d} stroke="currentColor" strokeWidth=".95" opacity={0.74 - i * 0.018} />
      })}
    </svg>
  )
}
function Cards({ b }: { b: Budget }) {
  const [info, setInfo] = useState<number | null>(null)
  const cards = [
    {
      title: 'Take-home pay',
      icon: Wallet,
      total: b.total,
      parts: b.cash,
      help: 'Monthly cash after estimated taxes, benefits, deductions and employee payroll investments. Employer contributions stay separate.',
    },
    {
      title: 'Planned spending',
      icon: ReceiptText,
      total: b.cost,
      parts: b.planned,
      help: 'All recurring expenses, savings goals and cash investments. Annual items are divided by 12 and rounded up to the next cent.',
    },
    {
      title: 'Left over (slosh)',
      icon: Coins,
      total: b.left,
      parts: b.slosh,
      help: 'Take-home pay minus assigned expenses and goals. Each person keeps their own remainder. A negative amount means that person is short.',
    },
  ]
  return (
    <div className={s.cards}>
      {cards.map(({ title, icon: Icon, total, parts }, i) => {
        const valid = i === 0 ? b.ready : b.status !== 'Incomplete'
        return (
          <section key={title} className={s.metric}>
            <Waves index={i} />
            <button className={s.metricTitle} onClick={() => setInfo(i)}>
              <Icon size={19} />
              {title}
              <CircleHelp size={14} />
            </button>
            <div className={cx(s.big, total < 0 && u.bad)}>{usd(valid ? total : null)}</div>
            <div className={s.parts}>
              {parts.map((v, j) => (
                <span key={j}>
                  <i data-i={j} />
                  <span className={u.truncate}>{b.names[j]}</span>
                  <b data-short={v < 0}>{usd(valid ? v : null)}</b>
                </span>
              ))}
            </div>
          </section>
        )
      })}
      {info != null && (
        <Modal title={cards[info].title} close={() => setInfo(null)}>
          <p>{cards[info].help}</p>
        </Modal>
      )}
    </div>
  )
}
export function SplitDetails({ b }: { b: Budget }) {
  return (
    <div className={u.tight}>
      <p>
        Each proportional share uses take-home pay plus the employer 401(k) match. A match increases the
        share without adding spendable cash. Employer HSA contributions stay out of the split.
      </p>
      <div className={u.scroll}>
        <table>
          <thead>
            <tr>
              <th>Monthly</th>
              {b.names.map((name, i) => (
                <th key={i}>{name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[
              ['Take-home pay', ...b.cash.map(usd)],
              ['Employer match', ...b.pay.map((p) => usd(p.matchMonthly))],
              ['Split basis', ...b.basis.map(usd)],
              ['Cash share', ...b.cash.map((v) => pct(weight(v, b.total)))],
              ['Expense share', ...b.shares.map(pct)],
            ].map((row) => (
              <tr key={row[0]}>
                {row.map((v, j) => (
                  <td key={j}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
type Props = { b: Budget; plan: Plan; go: (page: Page) => void; edit: (row: Expense) => void }
function Breakdown({ b, plan, go, edit }: Props) {
  const [expanded, setExpanded] = useState<string[]>([])
  const [showSplit, setShowSplit] = useState(false)
  const groups = b.groups.filter((g) => g.rows.length)
  return (
    <section className={cx(u.flat, s.breakdown)}>
      <div className={cx(u.spread, s.heading)}>
        <h2>Monthly breakdown</h2>
        <button className={u.mini} onClick={() => go('Monthly plan')}>
          <Pencil size={14} /> Edit plan
        </button>
      </div>
      <table className={s.breakTable}>
        <thead>
          <tr>
            <th>Category</th>
            {b.names.map((v, i) => (
              <th key={i}>
                <button title="How the proportional split works" onClick={() => setShowSplit(true)}>
                  <span className={u.truncate}>{v}</span>
                  <span className={s.percent} data-i={i}>
                    {pct(b.shares[i])}
                  </span>
                </button>
              </th>
            ))}
            <th>Household</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const open = expanded.includes(g.id)
            const toggle = () =>
              setExpanded(open ? expanded.filter((id) => id !== g.id) : [...expanded, g.id])
            return (
              <Fragment key={g.id}>
                <tr className={s.group} onClick={toggle}>
                  <td>
                    <button aria-expanded={open}>
                      <ChevronRight className={open ? s.open : ''} size={15} />
                      <GroupIcon color={g.color} />
                      <span>{g.name}</span>
                    </button>
                  </td>
                  {g.parts.map((v, i) => (
                    <td key={i}>{usd(v)}</td>
                  ))}
                  <td>{usd(g.amount)}</td>
                </tr>
                {open &&
                  g.rows.map((row) => {
                    const item = plan.expenses.find((e) => e.id === row.id)!
                    return (
                      <tr className={s.sub} key={row.id} onClick={() => edit(item)}>
                        <td>
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              edit(item)
                            }}
                          >
                            {row.name}
                            <small>{splitNames(plan)[row.split]}</small>
                          </button>
                        </td>
                        {row.parts.map((v, i) => (
                          <td key={i}>{usd(v)}</td>
                        ))}
                        <td>{usd(row.amount)}</td>
                      </tr>
                    )
                  })}
              </Fragment>
            )
          })}
          {!groups.length && (
            <tr>
              <td colSpan={4}>
                <button className={u.link} onClick={() => go('Monthly plan')}>
                  Add expenses and goals <ArrowUpRight size={16} />
                </button>
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          {[
            ['Total planned', ...b.planned, b.cost],
            ['Left over (slosh)', ...b.slosh, b.left],
          ].map(([label, ...parts]) => (
            <tr key={label}>
              <td>{label}</td>
              {parts.map((v, i) => (
                <td key={i} className={Number(v) < 0 ? u.bad : undefined}>
                  {usd(Number(v))}
                </td>
              ))}
            </tr>
          ))}
        </tfoot>
      </table>
      {showSplit && (
        <Modal title="How your split works" close={() => setShowSplit(false)}>
          <SplitDetails b={b} />
        </Modal>
      )}
    </section>
  )
}
function Allocation({ b }: { b: Budget }) {
  const [who, setWho] = useState(-1),
    [hover, setHover] = useState(-1)
  const pick = (values: number[], total: number) => (who === -1 ? total : values[who])
  const cash = pick(b.cash, b.total),
    left = pick(b.slosh, b.left),
    cost = pick(b.planned, b.cost)
  const amount = Math.max(cash, cost)
  const slices = [
    ...b.groups.map((g) => ({ name: g.name, value: pick(g.parts, g.amount), color: g.color })),
    { name: 'Slosh', value: left, color: -1 },
  ].filter((g) => g.value > 0)
  const selected = slices[hover]
  let offset = 0
  return (
    <section className={cx(u.flat, s.allocation)}>
      <div className={cx(s.heading, u.spread)}>
        <h2>Cash allocation</h2>
        <div className={s.selector}>
          <select
            aria-label="Cash allocation for"
            value={who}
            onChange={(e) => {
              setWho(+e.target.value)
              setHover(-1)
            }}
          >
            <option value={-1}>Household</option>
            {b.names.map((n, i) => (
              <option key={i} value={i}>
                {n}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </div>
      </div>
      <div className={s.ring} onMouseLeave={() => setHover(-1)}>
        <svg viewBox="0 0 240 240" role="img" aria-label="Cash allocation. Values in the table below.">
          {slices.map(({ value, color }, i) => {
            const fraction = value / amount
            const start = offset
            offset += fraction
            const gap = slices.length === 1 ? 0 : Math.min(0.005, fraction * 0.33)
            return (
              <circle
                key={i}
                cx="120"
                cy="120"
                r="100"
                fill="none"
                stroke={tint(color)}
                strokeWidth={hover === i ? 36 : 31}
                strokeDasharray={(fraction - gap) * Math.PI * 200 + ' ' + Math.PI * 200}
                transform={'rotate(' + ((start + gap / 2) * 360 - 90) + ' 120 120)'}
                opacity={selected && hover !== i ? 0.54 : 1}
                onMouseEnter={() => setHover(i)}
              />
            )
          })}
        </svg>
        <div className={s.middle}>
          <small>{selected ? selected.name : left < 0 ? 'Planned costs' : 'Take-home'}</small>
          <strong>{usd(selected?.value ?? amount)}</strong>
        </div>
      </div>
      {left < 0 && <div className={u.warn}>{usd(-left)} short. Percentages use planned costs.</div>}
      <table className={s.legend} aria-label="Cash allocation values" onMouseLeave={() => setHover(-1)}>
        <tbody>
          {slices.map(({ name, value, color }, i) => (
            <tr key={i} onMouseEnter={() => setHover(i)} data-active={hover === i}>
              <td>
                <span style={{ backgroundColor: tint(color) }} />
                {name}
              </td>
              <td>{usd(value)}</td>
              <td>{pct(value / amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
export function Outlook({ b, plan, go }: Omit<Props, 'edit'>) {
  let result
  try {
    result = project(plan, b)
  } catch {
    result = null
  }
  return (
    <div className={u.two}>
      <section className={cx(u.panel, u.stack)}>
        <div className={u.spread}>
          <h2 className={u.row}>
            <WalletCards size={20} className={u.muted} />
            Payroll investments
          </h2>
          <button className={u.link} onClick={() => go('Income')}>
            Income <ArrowUpRight size={16} />
          </button>
        </div>
        <div className={u.scroll}>
          <table>
            <thead>
              <tr>
                <th>Monthly</th>
                <th>401(k)</th>
                <th>Match</th>
                <th>HSA incl. employer</th>
              </tr>
            </thead>
            <tbody>
              {b.pay.map((p, i) => (
                <tr key={i}>
                  <td>{b.names[i]}</td>
                  <td>{usd(p.kMonthly - p.matchMonthly)}</td>
                  <td>{usd(p.matchMonthly)}</td>
                  <td>{usd(p.hsaMonthly)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Payroll and cash investments are {pct(b.investing)} of net compensation. Payroll savings are
          separate from take-home pay.
        </p>
      </section>
      <section className={cx(u.panel, u.stack)}>
        <div className={u.spread}>
          <h2 className={u.row}>
            <Landmark size={20} className={u.muted} />
            Retirement outlook
          </h2>
          <button className={u.link} onClick={() => go('Retirement')}>
            Contributions <ArrowUpRight size={16} />
          </button>
        </div>
        {result ? (
          <>
            <Line label="Target at retirement" value={usd(result.future)} />
            {result.base?.coast ? (
              <>
                <Line
                  label="Projected assets"
                  value={usd(result.base.coast.scenarios[0].atRetirement)}
                />
                <Line
                  label="Monthly contributions"
                  value={usd(result.base.coast.scenarios[0].monthly)}
                />
              </>
            ) : (
              <p>
                {result.base
                  ? 'Check the contribution end ages in Retirement.'
                  : 'Complete your balances and cover the plan to see projections.'}
              </p>
            )}
          </>
        ) : (
          <p>Set a spending target and add investments to explore retirement.</p>
        )}
      </section>
    </div>
  )
}
export function Overview(props: Props) {
  return (
    <>
      <Cards b={props.b} />
      {props.b.status !== 'Incomplete' ? (
        <>
          <div className={s.columns}>
            <Breakdown {...props} />
            <Allocation b={props.b} />
          </div>
          <Outlook {...props} />
        </>
      ) : (
        <section className={cx(u.panel, u.stack)}>
          <h2>Finish setting up your plan</h2>
          <div className={u.row}>
            <button className={u.button} onClick={() => props.go('Household')}>
              Household
            </button>
            <button className={u.button} onClick={() => props.go('Income')}>
              <Banknote size={17} /> Income
            </button>
            <button className={u.button} onClick={() => props.go('Monthly plan')}>
              <ListFilter size={16} /> Monthly plan
            </button>
          </div>
        </section>
      )}
    </>
  )
}
