import { planSchema } from './model'
import type { Plan } from './model'
import { budget } from './budget'
import { z } from 'zod'

export const snapshot = z.strictObject({
  revision: z.int().nonnegative(),
  edited: z.iso.datetime(),
  plan: planSchema,
})
export type Snapshot = z.infer<typeof snapshot>
export function validate(data: unknown) {
  const value = snapshot.parse(data)
  budget(value.plan)
  return value
}
export const makeSnapshot = (plan: Plan, revision: number): Snapshot => ({
  plan,
  revision,
  edited: new Date().toISOString(),
})
const store = 'workspace'
export function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('tandem-budget', 1)
    request.onupgradeneeded = () => request.result.createObjectStore(store)
    request.onblocked = request.onerror = () => reject(new Error('Storage unavailable'))
    request.onsuccess = () => resolve(request.result)
  })
}
export function read(db: IDBDatabase, key = 'plan') {
  return new Promise<unknown>((resolve, reject) => {
    const r = db.transaction(store).objectStore(store).get(key)
    r.onerror = () => reject(r.error)
    r.onsuccess = () => resolve(r.result)
  })
}
export class Conflict extends Error {}
// Compare within the write transaction. A random revision prevents a deleted
// household and a newly created household from ever sharing the same revision.
export function write(db: IDBDatabase, plan: Plan | null, expected: number | null) {
  const rev = crypto.getRandomValues(new Uint32Array(1))[0] || 1
  const next = plan && validate(makeSnapshot(plan, rev))
  return new Promise<Snapshot | null>((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite')
    const table = tx.objectStore(store)
    const r = table.get('plan')
    let conflict = false
    r.onsuccess = () => {
      if ((r.result === undefined ? null : r.result?.revision) !== expected) {
        conflict = true
        tx.abort()
      } else if (next) table.put(next, 'plan')
      else table.clear()
    }
    tx.oncomplete = () => resolve(next)
    tx.onabort = () => reject(conflict ? new Conflict() : tx.error)
  })
}
export function recordBackup(db: IDBDatabase, date: string) {
  const storeRef = db.transaction(store, 'readwrite').objectStore(store)
  const r = storeRef.get('plan')
  r.onsuccess = () => {
    if (r.result) storeRef.put(date, 'backup')
  }
}
export function download(data: unknown) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
  )
  a.href = url
  a.download = 'tandem-backup.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
