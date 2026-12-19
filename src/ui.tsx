import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { CircleCheck, Info, TriangleAlert, X } from 'lucide-react'
import type { Cents } from './money'
import { dollars, parseMoney, usd } from './money'
import type { Budget } from './budget'
import u from './ui.module.css'
export { u }
export const cx = (...classes: (string | undefined | false)[]) => classes.filter(Boolean).join(' ')
export function Avatar({ name, i }: { name: string; i: number }) {
  return (
    <span aria-hidden className={u.avatar} data-i={i}>
      {Array.from(name.trim())[0]?.toUpperCase()}
    </span>
  )
}
export function Status({ b }: { b: Budget }) {
  const Icon = b.status === 'Covered' ? CircleCheck : TriangleAlert
  return (
    <span className={u.pill} data-state={b.status}>
      <Icon size={14} />
      {b.status}
    </span>
  )
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const modal = ref.current!
    modal.showModal()
    return () => modal.close()
  }, [])
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className={cx(u.stack, u.pad)}>
        <div className={u.spread}>
          <h2>{title}</h2>
          <button className={u.icon} aria-label="Close" onClick={close}>
            <X size={19} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
type Numeric<T> = {
  label: string
  value: T | null
  change: (value: T | null) => void
  placeholder?: string
}
export function Money({ label, value, change, placeholder = '0.00' }: Numeric<Cents>) {
  const [raw, setRaw] = useState<string | null>(null)
  const invalid = !!raw && parseMoney(raw) === null
  return (
    <label className={u.field}>
      {label}
      <span className={u.money}>
        <input
          aria-label={label}
          aria-invalid={invalid}
          inputMode="decimal"
          placeholder={placeholder}
          value={raw ?? (value == null ? '' : usd(value).slice(1))}
          onFocus={(e) => {
            if (!invalid) setRaw(value == null ? '' : dollars(value))
            e.target.select()
          }}
          onChange={(e) => {
            setRaw(e.target.value)
            change(parseMoney(e.target.value))
          }}
          onBlur={() => {
            if (!invalid) setRaw(null)
          }}
        />
      </span>
      {invalid && (
        <small role="alert" className={u.bad}>
          Enter a nonnegative amount with up to two decimal places.
        </small>
      )}
    </label>
  )
}
export function Num({
  label,
  hint,
  value,
  change,
  min = 0,
  max = 120,
  decimal = false,
  placeholder = '',
}: Numeric<number> & { min?: number; max?: number; decimal?: boolean; hint?: string }) {
  const id = useId()
  const [showHint, setShowHint] = useState(false)
  const [raw, setRaw] = useState<string | null>(null)
  const valid = (s: string) =>
    s !== '' &&
    Number(s) >= min &&
    Number(s) <= max &&
    (decimal ? /^-?(?:\d+\.?\d*|\.\d+)$/ : /^\d+$/).test(s)
  const invalid = !!raw && !valid(raw)
  return (
    <div className={u.field}>
      <div className={u.fieldLabel}>
        <label htmlFor={id}>{label}</label>
        {hint && (
          <>
            <button
              type="button"
              aria-label={'About ' + label}
              aria-describedby={id + '-hint'}
              onMouseEnter={() => setShowHint(true)}
              onMouseLeave={() => setShowHint(false)}
              onFocus={() => setShowHint(true)}
              onBlur={() => setShowHint(false)}
              onClick={(e) => {
                e.currentTarget.focus()
                setShowHint(true)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setShowHint(false)
              }}
            >
              <Info size={15} />
            </button>
            <span id={id + '-hint'} role="tooltip" className={u.tooltip} hidden={!showHint}>
              {hint}
            </span>
          </>
        )}
      </div>
      <input
        id={id}
        aria-describedby={hint ? id + '-hint' : undefined}
        aria-label={label}
        aria-invalid={invalid}
        inputMode={decimal ? 'decimal' : 'numeric'}
        value={raw ?? value ?? ''}
        placeholder={placeholder}
        onChange={(e) => {
          const s = e.target.value
          setRaw(s)
          change(valid(s) ? Number(s) : null)
        }}
        onBlur={() => {
          if (!invalid) setRaw(null)
        }}
      />
      {invalid && (
        <small className={u.bad}>
          Use {decimal ? 'a number' : 'a whole number'} from {min} to {max}.
        </small>
      )}
    </div>
  )
}
export function Select<T extends string>({
  label,
  value,
  options,
  change,
}: {
  label: string
  value: T
  options: Record<T, string>
  change: (s: T) => void
}) {
  return (
    <label className={u.field}>
      {label}
      <select aria-label={label} value={value} onChange={(e) => change(e.target.value as T)}>
        {Object.entries<string>(options).map(([v, label]) => (
          <option value={v} key={v}>
            {label}
          </option>
        ))}
      </select>
    </label>
  )
}
export function Line({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className={u.spread}>
      <span className={u.muted}>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}
export type Page = 'Overview' | 'Monthly plan' | 'Income' | 'Retirement' | 'Household' | 'Data & privacy'
