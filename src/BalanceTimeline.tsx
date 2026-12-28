import { useLayoutEffect, useRef, useState } from 'react'
import { GripVertical, RotateCcw } from 'lucide-react'
import { both, cents, signed, sum, usd } from './money'
import type { Cents, Pair } from './money'
import { ages, duration, nominal } from './projection'
import { dateControl, scheduleOf } from './retirementTimeline'
import type { Comparison, Milestone, Schedule, Scope } from './retirementTimeline'
import type { ComparisonProps } from './RetirementProjection'
import { cx, u } from './ui'
import s from './Retirement.module.css'

export type SimulationControls = {
  extra: Cents
  changeExtra: (amount: Cents, parts?: Pair<Cents>) => void
  changeDates: (dates: Schedule) => void
  individual: boolean
  setIndividual: (individual: boolean) => void
  reset: () => void
}

type Props = ComparisonProps & {
  controls: SimulationControls
  timeline: Comparison
  setDollars: (dollars: Comparison['dollars']) => void
  years: number
  setYears: (years: number) => void
  m: number
  select: (month: number) => void
}

const compact = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
})
const colors = ['var(--a)', 'var(--b)']
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
const year = new Date().getFullYear()
const milestones = ['stop', 'retire'] as const
const hue = (key: Milestone) => (key === 'stop' ? 'var(--a)' : 'var(--swatch3)')

function Deposits({ controls, b, coast }: Props) {
  const { extra, changeExtra, individual } = controls
  const slider = (i?: 0 | 1) => {
    const amount = i == null ? extra : coast.assigned[i]
    const name = i == null ? '' : b.names[i] + ' '
    return (
      <label key={i} className={s.extra}>
        <span className={u.spread}>
          {name || 'Extra per month'}
          <strong>{signed(amount)}</strong>
        </span>
        <input
          type="range"
          aria-label={name + 'Extra monthly investment'}
          min={0}
          step={2500}
          max={Math.max(250000, amount)}
          value={amount}
          aria-valuetext={usd(amount)}
          onChange={(e) => {
            const next = cents(+e.target.value)
            if (i == null) return changeExtra(next)
            const parts = both((j) => (j === i ? next : coast.assigned[j]))
            if (Number.isSafeInteger(parts[0] + parts[1])) changeExtra(sum(...parts), parts)
          }}
        />
      </label>
    )
  }
  return (
    <div className={s.extraPanel}>
      {individual ? (
        <>
          <small>Extra per month by funder</small>
          <div className={s.extraPair}>{both(slider)}</div>
        </>
      ) : (
        slider()
      )}
      <div className={u.spread}>
        <small>Current {usd(coast.scenarios[0].monthly)}</small>
        <small>Adjusted {usd(coast.scenarios[1].monthly)}</small>
      </div>
    </div>
  )
}

type Pin = {
  scope: Scope
  key: Milestone
  control: ReturnType<typeof dateControl>
  left: number
  top: number
  width: number
  anchor: number
}

function DateHandle({ pin, props, pixels }: { pin: Pin; props: Props; pixels: number }) {
  const { plan, b, controls } = props
  const { scope, key, control, left, top, width } = pin
  const { value, min, max, move } = control
  const drag = useRef<{ id: number; x: number; start: number } | null>(null)
  const individual = scope !== 'both'
  const person = individual ? b.names[scope] : ''
  const dates = scheduleOf(plan)
  const staggered = !individual && dates[0][key] !== dates[1][key]
  const label =
    key === 'stop'
      ? staggered
        ? 'Last deposit'
        : 'Stop deposits'
      : staggered
        ? 'Both retired'
        : 'Retire'
  const age = plan.partners[individual ? scope : 0].age!
  const time =
    !individual && (staggered || age !== plan.partners[1].age)
      ? value
        ? 'In ' + value + 'y'
        : 'Today'
      : 'Age ' + (age + value)
  const when = time + ' · ' + (year + value)
  const change = (next: number) => {
    if (clamp(next, min, max) !== value) controls.changeDates(move(next))
  }
  return (
    <button
      type="button"
      role="slider"
      className={s.pin}
      data-date={key}
      style={{ left, top, width }}
      aria-label={
        (individual ? person + ' ' : '') + (key === 'stop' ? 'Stop deposits' : 'Retirement age')
      }
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={when}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = { id: e.pointerId, x: e.clientX, start: value }
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (d && d.id === e.pointerId) change(d.start + Math.round((e.clientX - d.x) / pixels))
      }}
      onLostPointerCapture={() => {
        drag.current = null
      }}
      onKeyDown={(e) => {
        const keys: Record<string, number> = {
          ArrowLeft: value - 1,
          ArrowDown: value - 1,
          ArrowRight: value + 1,
          ArrowUp: value + 1,
          Home: min,
          End: max,
          PageUp: value + 5,
          PageDown: value - 5,
        }
        if (!Object.hasOwn(keys, e.key)) return
        e.preventDefault()
        change(keys[e.key])
      }}
    >
      <GripVertical size={14} />
      <span>
        <span>
          {individual && <b>{person} · </b>}
          {individual && key === 'stop' ? 'Stop' : label}
        </span>
        <strong>{when}</strong>
      </span>
    </button>
  )
}

function Plot(props: Props) {
  const { plan, controls, timeline, changed, coast, m } = props
  const { path, goal, end } = timeline
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  const w = Math.max(230, width)
  const left = w < 360 ? 45 : 54
  const right = w - 10
  const pixels = (right - left) / (end / 12 || 1)
  const x = (month: number) => left + (month / 12) * pixels
  const scopes: Scope[] = controls.individual ? [0, 1] : ['both']
  const top = scopes.length * 56 + 16
  const bottom = top + clamp(w * 0.33, 145, 240)
  const highest = Math.max(100, ...path.flatMap((v) => v.planned))
  const scale = 10 ** Math.floor(Math.log10(highest / 2))
  const peak = Math.ceil(highest / scale) * scale
  const y = (value: number) => bottom - ((bottom - top - 6) * value) / peak
  const dates = scheduleOf(plan)
  const size = Math.min((w - 6) / 2, controls.individual ? 144 : 128)
  const pins = scopes.flatMap((scope, row) => {
    const controls = milestones.map((key) => dateControl(plan, dates, end / 12, scope, key))
    const [a, b] = controls.map((c) => x(c.value * 12))
    // Shift labels away from one another without moving their guide lines.
    const first = clamp(Math.min(a - size / 2, (a + b) / 2 - size - 3), 0, w - 2 * size - 6)
    return milestones.map((key, i): Pin => ({
      key,
      scope,
      control: controls[i],
      width: size,
      top: row * 56,
      anchor: i ? b : a,
      left: i ? clamp(b - size / 2, first + size + 6, w - size) : first,
    }))
  })
  const desired = end / 12 / Math.max(2, Math.floor((right - left) / 57))
  const tick = [1, 2, 5, 10, 15, 20, 25, 30, 40, 60, 90].find((n) => n >= desired) ?? 100
  const ticks = [0]
  for (let n = tick; n < end / 12 - tick * 0.65; n += tick) ticks.push(n)
  if (end) ticks.push(end / 12)
  const sameAge = plan.partners[0].age === plan.partners[1].age
  const lines = changed ? [0, 1] : [0]
  const active = changed ? 1 : 0
  const points = lines.map((i) =>
    path.map((row) => x(row.m).toFixed(2) + ',' + y(row.planned[i]).toFixed(2)).join(' '),
  )
  return (
    <div className={s.plot} ref={ref}>
      <svg
        width="100%"
        height={bottom + 29}
        role="img"
        aria-label={
          'Projected portfolio balances by month in ' +
          (timeline.dollars === 'today' ? 'today’s dollars' : 'future dollars') +
          '. Deposits end ' +
          nominal(coast.last) +
          ', retirement ' +
          nominal(goal) +
          ', drawdown ' +
          duration(end - goal) +
          '.'
        }
      >
        {[
          [0, coast.last, 'var(--a)'],
          [coast.last, goal, 'var(--muted)'],
          [goal, end, 'var(--swatch3)'],
        ].map(([from, to, color], i) => (
          <rect
            key={i}
            x={x(+from)}
            y={top}
            width={x(+to) - x(+from)}
            height={bottom - top}
            fill={String(color)}
            opacity={i === 1 ? '.045' : '.09'}
          />
        ))}
        {[0, 0.25, 0.5, 0.75, 1].map((q) => (
          <g key={q}>
            <path d={'M' + left + ' ' + y(q * peak) + 'H' + right} stroke="var(--line)" />
            {q % 0.5 === 0 && (
              <text x={left - 6} y={y(q * peak) + 4} textAnchor="end">
                {compact.format((q * peak) / 100)}
              </text>
            )}
          </g>
        ))}
        {ticks.map((t) => (
          <text
            key={t}
            x={x(t * 12)}
            y={bottom + 20}
            textAnchor={t && t === end / 12 ? 'end' : 'middle'}
          >
            {sameAge ? (t ? '' : 'Age ') + (plan.partners[0].age! + t) : year + t}
          </text>
        ))}
        {milestones.map((key) => {
          const earlier = Math.min(dates[0][key], dates[1][key])
          return (
            dates[0][key] !== dates[1][key] && (
              <path
                key={key}
                d={'M' + x(earlier * 12) + ' ' + top + 'V' + bottom}
                stroke={hue(key)}
                strokeDasharray="4 4"
              />
            )
          )
        })}
        {pins.map((pin) => (
          <path
            key={pin.scope + pin.key}
            fill="none"
            d={
              'M' +
              (pin.left + size / 2) +
              ' ' +
              (pin.top + 46) +
              'L' +
              pin.anchor +
              ' ' +
              (pin.top + 62) +
              'V' +
              top
            }
            stroke={hue(pin.key)}
            opacity=".8"
          />
        ))}
        {milestones.map((key) => (
          <path
            key={key}
            d={'M' + x(key === 'stop' ? coast.last : goal) + ' ' + top + 'V' + bottom}
            stroke={hue(key)}
          />
        ))}
        <polygon
          points={left + ',' + bottom + ' ' + points[active] + ' ' + x(end) + ',' + bottom}
          fill={colors[active]}
          opacity=".08"
        />
        {lines.map((i) => (
          <polyline
            key={i}
            points={points[i]}
            fill="none"
            stroke={colors[i]}
            strokeWidth={changed && !i ? 2 : 2.7}
            strokeDasharray={changed && !i ? '6 4' : undefined}
          />
        ))}
        {pins.map((pin) => (
          <circle
            key={pin.scope + pin.key}
            cx={pin.anchor}
            cy={y(path[pin.control.value * 12].planned[active])}
            r="4.5"
            fill={hue(pin.key)}
            stroke="var(--panel)"
            strokeWidth="1.5"
          />
        ))}
        {m !== goal && (
          <path
            d={'M' + x(m) + ' ' + top + 'V' + bottom}
            stroke="var(--secondary)"
            strokeDasharray="5 4"
          />
        )}
        {lines.map((i) => (
          <circle
            key={i}
            cx={x(m)}
            cy={y(path[m].planned[i])}
            r="4.5"
            fill={colors[i]}
            stroke="var(--panel)"
            strokeWidth="1.5"
          />
        ))}
      </svg>
      {pins.map((pin) => (
        <DateHandle key={pin.scope + pin.key} pin={pin} props={props} pixels={pixels} />
      ))}
    </div>
  )
}

export function BalanceTimeline(props: Props) {
  const { plan, b, coast, timeline, years, setYears, changed, m, select, controls } = props
  const { path, currentGoal, goal, end, gaps, dollars } = timeline
  const today = dollars === 'today'
  const { last } = coast
  const labels = changed ? ['Current', 'Adjusted'] : ['Current']
  const row = path[m]
  const date = (month: number) => {
    const when =
      month === goal
        ? goal === currentGoal
          ? 'At retirement'
          : 'Adjusted retirement'
        : month > goal
          ? duration(month - goal) + ' into retirement'
          : month
            ? duration(month) + ' from now'
            : 'Today'
    return when + ' · ' + ages(plan, month, b.names)
  }
  const jump = (month: number, label: string) => (
    <button aria-pressed={m === month} onClick={() => select(month)}>
      {label}
    </button>
  )
  const values = (amounts: readonly (Cents | undefined)[]) => (
    <span className={u.row}>
      {labels.map((label, i) => (
        <strong key={label} style={{ color: colors[i] }}>
          {changed && label + ' '}
          {usd(amounts[i])}
        </strong>
      ))}
    </span>
  )
  const delay = goal - currentGoal
  const endDelta = path[end].planned[1] - path[end].planned[0]
  const first = path[goal + 1]?.spending
  const dates = scheduleOf(plan)
  const different = milestones.some((key) => dates[0][key] !== dates[1][key])
  return (
    <div className={u.tight}>
      <div className={u.spread}>
        <h2>Retirement simulator</h2>
        <button className={u.link} onClick={controls.reset}>
          <RotateCcw size={14} /> Reset
        </button>
      </div>
      <div className={u.spread}>
        <label className={cx(u.check, s.individual)}>
          <input
            type="checkbox"
            checked={controls.individual}
            onChange={(e) => controls.setIndividual(e.target.checked)}
          />
          Adjust individually
        </label>
        <label className={s.period}>
          End year
          <select
            aria-label="Projection end year"
            value={years}
            onChange={(e) => setYears(+e.target.value)}
          >
            <option value={0}>Retirement</option>
            {[10, 20, 30, 40, 50].map((n) => (
              <option key={n} value={n} disabled={currentGoal + 12 * n < goal}>
                {year + currentGoal / 12 + n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Deposits {...props} />
      <div className={s.chartHeader}>
        <div className={s.chartTitle}>
          <h3>Portfolio balance</h3>
          <span className={cx(u.row, s.legend)}>
            {labels.map((label, i) => (
              <small key={label} style={{ color: colors[i] }}>
                {label}
              </small>
            ))}
          </span>
        </div>
        <div className={s.dates} role="group" aria-label="Projection dollars">
          <button aria-pressed={today} onClick={() => props.setDollars('today')}>
            Today’s dollars
          </button>
          <button aria-pressed={!today} onClick={() => props.setDollars('future')}>
            Future dollars
          </button>
        </div>
      </div>
      <Plot {...props} />
      <div className={s.phases}>
        <span>
          Saving <b>{duration(last)}</b>
        </span>
        <span>
          Coasting <b>{duration(goal - last)}</b>
        </span>
        <span>
          Drawdown <b>{duration(end - goal)}</b>
        </span>
      </div>
      <small>
        {today &&
          'Amounts reflect today’s purchasing power at ' +
            plan.retirement.inflation +
            '% annual inflation. '}
        Drag the dates or use the arrow keys.{' '}
        {different && !controls.individual && 'Linked dates move by the same number of years. '}
        {years === 0
          ? 'The chart ends at the later retirement date.'
          : 'Adjustments stay in the simulator.'}
      </small>
      {different && !controls.individual && (
        <div className={s.schedule}>
          {dates.map((d, i) => (
            <small key={i}>
              {b.names[i]} · Stop {year + d.stop} · Retire {year + d.retire}
            </small>
          ))}
        </div>
      )}
      <div className={s.outcomes} aria-live="polite">
        <div>
          <small>At retirement · {year + goal / 12}</small>
          <strong>{usd(path[goal].planned[1])}</strong>
          <small>
            {delay
              ? duration(Math.abs(delay)) + (delay < 0 ? ' earlier' : ' later') + ' than current'
              : ages(plan, goal, b.names)}
          </small>
        </div>
        {end > goal && (
          <div>
            <small>
              {gaps[1]
                ? 'First spending gap'
                : plan.partners[0].age === plan.partners[1].age
                  ? 'Left at age ' + (plan.partners[0].age! + end / 12)
                  : 'Left in ' + (year + end / 12)}
            </small>
            <strong className={gaps[1] ? u.bad : undefined}>
              {gaps[1] ? ages(plan, gaps[1].m - 1) : usd(path[end].planned[1])}
            </strong>
            <small
              className={
                changed && !gaps[1] && endDelta ? (endDelta > 0 ? u.good : s.decrease) : undefined
              }
            >
              {gaps[1]
                ? usd(path[end].planned[1]) + ' left in ' + (year + end / 12)
                : changed
                  ? signed(endDelta) + ' vs. current'
                  : date(end)}
            </small>
          </div>
        )}
      </div>
      {labels.map((label, i) => {
        const gap = gaps[i]
        if (!gap) return null
        const since = gap.m - 1 - (i ? goal : currentGoal)
        return (
          <small key={label} className={u.warn}>
            {changed && label + ' · '}
            {gap.shortfall[i] === 'empty' ? 'Savings run out' : 'Available funds first fall short'}{' '}
            {since ? duration(since) + ' into retirement' : 'at retirement'} (
            {ages(plan, gap.m - 1, b.names)}). <button onClick={() => select(gap.m)}>See month</button>
          </small>
        )
      })}
      <div>
        <input
          type="range"
          aria-label="Projection month"
          aria-description={today ? 'Amounts in today’s dollars' : 'Amounts in future dollars'}
          min={0}
          max={end}
          value={m}
          aria-valuetext={
            row.spending != null
              ? date(m) +
                ', ' +
                labels
                  .map(
                    (label, i) =>
                      label + ' balance ' + usd(row.planned[i]) + ', withdrawn ' + usd(row.withdrawn[i]),
                  )
                  .join(', ')
              : nominal(m) + ', ' + ages(plan, m, b.names)
          }
          onChange={(e) => select(+e.target.value)}
        />
        <div className={cx(s.dates, s.jumps)} role="group" aria-label="Jump to month">
          {goal > 0 && jump(0, 'Today')}
          {last > 0 && last < goal && jump(last, 'Deposits end')}
          {jump(goal, 'Retirement')}
          {end > goal && jump(end, '+' + duration(end - goal))}
        </div>
        <div className={s.readout}>
          <div className={u.spread}>
            <span>{date(m)}</span>
            {values(row.planned)}
          </div>
          {row.spending != null && (
            <div className={u.spread}>
              {row.withdrawn.every((v, i) => v === row.spending && !row.shortfall[i]) ? (
                <small>Withdrew {usd(row.spending)} this month.</small>
              ) : (
                <>
                  <small>Withdrawn this month · {usd(row.spending)} needed in retirement</small>
                  {values(row.withdrawn)}
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {first != null && (
        <small>
          {today
            ? 'Spending stays at ' + usd(first) + ' a month in today’s dollars. '
            : 'Spending starts at ' +
              usd(first) +
              ' a month when you both retire and adjusts for inflation. '}
          Withdrawals come proportionally from available accounts.{' '}
          {plan.retirement.postRetirementGrowth == null
            ? 'Remaining balances keep their existing returns.'
            : 'All remaining balances earn ' +
              plan.retirement.postRetirementGrowth +
              '% annually before inflation.'}
        </small>
      )}
    </div>
  )
}
