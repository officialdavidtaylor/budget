import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'

if (existsSync('.git')) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
  const configured = git('config', '--default', '', '--get', 'core.hooksPath')
  if (configured && configured !== '.githooks') {
    console.warn(
      'Keeping your custom Git hooks. Run .githooks/pre-push from your existing pre-push hook.',
    )
  } else if (!configured) {
    git('config', '--local', 'core.hooksPath', '.githooks')
  }
}
