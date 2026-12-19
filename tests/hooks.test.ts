import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

test('pre-push checks the full range on first, existing and new branch pushes', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'tandem-hooks-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const options = {
    cwd: root,
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    encoding: 'utf8' as const,
    stdio: 'pipe' as const,
  }
  const git = (...args: string[]) => execFileSync('git', args, options).trim()
  const blocked = (ref: string, subject: string) => {
    const push = spawnSync('git', ['push', 'origin', ref], options)
    assert.notEqual(push.status, 0)
    assert.match(push.stderr, /Push blocked/)
    assert.ok(push.stderr.includes(subject), push.stderr)
  }
  git('init', '--initial-branch=main')
  git('init', '--bare', '--initial-branch=main', 'remote.git')
  git('remote', 'add', 'origin', join(root, 'remote.git'))
  git('config', 'user.name', 'Test')
  git('config', 'user.email', 'test@example.com')
  cpSync('.githooks', join(root, '.githooks'), { recursive: true })
  execFileSync(process.execPath, [resolve('scripts/install-hooks.mjs')], options)
  assert.equal(git('config', '--local', 'core.hooksPath'), '.githooks')

  git('commit', '--allow-empty', '-m', 'initial commit')
  blocked('main', 'initial commit')
  git('commit', '--allow-empty', '--amend', '-m', 'feat: launch Tandem')
  git('push', 'origin', 'main')
  git('commit', '--allow-empty', '-m', 'fix(storage)!: change backup schema')
  git('push', 'origin', 'main')
  git('push', 'origin', 'HEAD:refs/heads/topic')
  git('push', 'origin', ':refs/heads/topic')
  git('commit', '--allow-empty', '-m', 'feat:missing space')
  git('commit', '--allow-empty', '-m', 'docs: explain the new format')
  blocked('main', 'feat:missing space')
  blocked('HEAD:refs/heads/topic', 'feat:missing space')
})
