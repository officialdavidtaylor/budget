import { useEffect, useRef, useState } from 'react'
import { createPlan } from './model'
import type { Plan } from './model'
import { Conflict, download, makeSnapshot, open, read, recordBackup, validate, write } from './storage'
import type { Snapshot } from './storage'

type Status =
  | 'Loading'
  | 'Saving'
  | 'Saved on this device'
  | 'Temporary mode'
  | 'Unsaved changes'
  | 'Conflict'
  | 'Recovery'
export function useWorkspace() {
  const db = useRef<IDBDatabase | null>(null)
  const revision = useRef<number | null>(null)
  const broadcast = useRef<BroadcastChannel | null>(null)
  const chain = useRef(Promise.resolve())
  const generation = useRef(0)
  const latestWrite = useRef(0)
  const [status, setStatus] = useState<Status>('Loading')
  const [source, setSource] = useState<Snapshot | null>(null)
  const [example, setExample] = useState<Plan | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [backup, setBackup] = useState<string | null>(null)
  const original = useRef<unknown>(undefined)
  useEffect(() => {
    let active = true
    async function start() {
      try {
        const conn = await open()
        if (!active) {
          conn.close()
          return
        }
        db.current = conn
        const [item, last] = await Promise.all([read(conn), read(conn, 'backup')])
        if (!active) return
        if (item !== undefined) {
          try {
            const snap = validate(item)
            revision.current = snap.revision
            setSource(snap)
            setSaved(snap.edited)
            if (typeof last === 'string') setBackup(last)
          } catch {
            original.current = item
            setStatus('Recovery')
            return
          }
        } else setExample(createPlan(true))
        setStatus('Saved on this device')
      } catch {
        if (active) {
          setStatus('Temporary mode')
          setExample(createPlan(true))
        }
      }
    }
    void start()
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('tandem-changes')
      broadcast.current = channel
      channel.onmessage = ({ data }) => {
        if (data === 'deleted') {
          generation.current++
          revision.current = null
          setSource(null)
          setSaved(null)
          setBackup(null)
          setExample(createPlan(true))
          setStatus('Saved on this device')
          window.location.reload()
        }
      }
    }
    return () => {
      active = false
      db.current?.close()
      broadcast.current?.close()
    }
  }, [])
  const save = (plan: Plan | null) => {
    const snapshot = plan && makeSnapshot(plan, revision.current ?? 0)
    if (plan) setSource(snapshot)
    if (status === 'Conflict' || status === 'Recovery') return
    if (!db.current) {
      if (!plan) {
        setSource(null)
        setExample(createPlan(true))
        setBackup(null)
      }
      return
    }
    setStatus('Saving')
    const session = generation.current
    const sequence = ++latestWrite.current
    chain.current = chain.current.then(async () => {
      if (generation.current !== session) return
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const next = await write(db.current!, plan, revision.current)
          if (generation.current !== session) return
          revision.current = next?.revision ?? null
          setSaved(next?.edited ?? null)
          if (sequence === latestWrite.current) setStatus('Saved on this device')
          if (!next) {
            generation.current++
            setSource(null)
            setBackup(null)
            setExample(createPlan(true))
            broadcast.current?.postMessage('deleted')
          }
          return
        } catch (error) {
          if (error instanceof Conflict) {
            generation.current++
            setStatus('Conflict')
            return
          }
          if (attempt && sequence === latestWrite.current) setStatus('Unsaved changes')
          else await new Promise((resolve) => setTimeout(resolve, 500))
        }
      }
    })
  }
  const replace = (plan: Plan) => {
    void navigator.storage?.persist?.().catch(() => false)
    setExample(null)
    save(plan)
  }
  const exportPlan = (current = source) => {
    if (!current) return
    download({ ...current, revision: revision.current ?? 0 })
    const date = new Date().toISOString()
    setBackup(date)
    if (db.current) recordBackup(db.current, date)
  }
  return {
    status,
    example: !!example,
    plan: example ?? source?.plan,
    source,
    saved,
    backup,
    replace,
    exportPlan,
    update: (plan: Plan) => (example ? setExample(plan) : save(plan)),
    explore: () => setExample(createPlan(true)),
    resume: () => setExample(null),
    retry: () => source && save(source.plan),
    erase: () => save(null),
    recover: () => download(original.current),
  }
}
export type Workspace = ReturnType<typeof useWorkspace>
