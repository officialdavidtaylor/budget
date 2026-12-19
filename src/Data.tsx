import { useRef, useState } from 'react'
import { Download, FlaskConical, HardDrive, ShieldCheck, Trash2, Upload } from 'lucide-react'
import type { Workspace } from './useWorkspace'
import { validate } from './storage'
import type { Snapshot } from './storage'
import { labels } from './model'
import { budget } from './budget'
import { usd } from './money'
import { cx, Line, Modal, u } from './ui'

export type Action = 'restore' | 'export' | 'delete' | 'example'
type Props = { w: Workspace; show: (action: Action | null) => void; home: () => void }
const time = (t: string | null) => (t ? new Date(t).toLocaleString() : 'Never')
export function Data({ w, show, home }: Props) {
  return (
    <div className={u.two}>
      <section className={cx(u.panel, u.stack)}>
        <h2 className={u.row}>
          <HardDrive size={21} />
          Browser storage
        </h2>
        <Line label="Local plan" value={w.source ? w.status : 'No saved plan'} />
        <Line label="Last successful save" value={time(w.saved)} />
        <Line label="Last backup initiated" value={time(w.backup)} />
        <p>
          Your plan stays in this browser profile. Anyone using this profile can open it. Clearing site
          data may erase it. Save a backup before changing devices.
        </p>
        {w.example && (
          <div className={u.notice}>
            You’re exploring invented data. Example edits disappear on reload.{' '}
            {w.source ? 'Backup and deletion controls apply to your saved household.' : ''}
          </div>
        )}
        <div className={u.row}>
          {w.source && (
            <button className={u.primary} onClick={() => show('export')}>
              <Download size={16} /> Download backup
            </button>
          )}
          <button className={u.button} onClick={() => show('restore')}>
            <Upload size={16} /> Restore backup
          </button>
        </div>
      </section>
      <section className={cx(u.panel, u.stack)}>
        <h2 className={u.row}>
          <ShieldCheck size={21} />
          Privacy
        </h2>
        <p>
          Calculations run on your device. The app caches public files for offline use. There’s no
          sign-in, cloud sync, tracking or cloud recovery.
        </p>
        <p>
          Sharing the address opens the recipient’s own workspace. Restoring a backup on another device
          makes an independent copy. Changes won’t merge.
        </p>
        <p>Browser storage and downloaded files aren’t encrypted by this app. Keep backups private.</p>
        <div className={u.row}>
          <button
            className={u.button}
            onClick={() => {
              if (w.example && w.source) w.resume()
              else w.explore()
              home()
            }}
          >
            <FlaskConical size={16} />
            {w.example ? (w.source ? 'Return to plan' : 'Reset example') : 'Explore an example'}
          </button>
          {w.source && (
            <button
              className={u.danger}
              disabled={w.status === 'Conflict'}
              onClick={() => show('delete')}
            >
              <Trash2 size={16} /> Delete plan
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
export function DataModal({ w, action, show, home }: Props & { action: Action }) {
  const [file, setFile] = useState<Snapshot | null>(null)
  const [error, setError] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const close = () => show(null)
  const backup = (
    <>
      <p>
        The JSON backup contains your private household inputs in an unencrypted file. Store it somewhere
        safe.
      </p>
      <button
        className={u.button}
        onClick={() => {
          w.exportPlan()
          if (action === 'export') close()
        }}
      >
        <Download size={16} /> Download {action === 'export' ? 'backup' : 'current plan'}
      </button>
    </>
  )
  if (action === 'export')
    return (
      <Modal title="Download backup" close={close}>
        {backup}
      </Modal>
    )
  if (action === 'delete')
    return (
      <Modal title="Delete your plan?" close={close}>
        <p>
          This clears your saved household and local backup history across tabs for this site. Downloaded
          files stay on your device.
        </p>
        {backup}
        <div className={u.actions}>
          <button className={u.button} onClick={close}>
            Cancel
          </button>
          <button
            className={u.danger}
            onClick={() => {
              w.erase()
              close()
              home()
            }}
          >
            Delete permanently
          </button>
        </div>
      </Modal>
    )
  if (action === 'example')
    return (
      <Modal title="Example plan" close={close}>
        <p>
          Try changing the numbers for Alex and Sam. This example is temporary and keeps your own plan
          separate.
        </p>
        <button
          className={u.primary}
          onClick={() => {
            close()
            home()
          }}
        >
          Explore an example
        </button>
        <button
          className={u.button}
          onClick={() => {
            w.explore()
            close()
            home()
          }}
        >
          Reset example
        </button>
      </Modal>
    )
  return (
    <Modal title="Restore backup" close={close}>
      <p>Choose a Tandem JSON backup. Your file is checked locally.</p>
      <input
        type="file"
        accept=".json,application/json"
        aria-label="Backup file"
        ref={input}
        onChange={async (e) => {
          const f = e.target.files?.[0]
          setError(false)
          setFile(null)
          if (!f) return
          try {
            const result = validate(JSON.parse(await f.text()))
            if (input.current?.files?.[0] === f) setFile(result)
          } catch {
            setError(true)
          }
        }}
      />
      {error && <div className={u.warn}>Damaged or unsupported backup. Your plan is unchanged.</div>}
      {file && (
        <>
          <div className={cx(u.notice, u.tight)}>
            <h3>{labels(file.plan).join(' & ')}</h3>
            <Line label="Edited" value={time(file.edited)} />
            <Line label="Tax year" value="2026" />
            <Line label="Monthly plan" value={usd(budget(file.plan).cost)} />
          </div>
          {w.source && backup}
          <p>
            {w.source
              ? 'Restoring will replace your current plan.'
              : 'Restore this household in this browser?'}
          </p>
          <button
            className={u.primary}
            disabled={w.status === 'Conflict'}
            onClick={() => {
              w.replace(file.plan)
              close()
              home()
            }}
          >
            {w.source ? 'Replace current plan' : 'Confirm restore'}
          </button>
        </>
      )}
    </Modal>
  )
}
