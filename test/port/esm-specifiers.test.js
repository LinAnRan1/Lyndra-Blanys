import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const walk = dir => readdirSync(dir).flatMap(name => {
  const p = join(dir, name)
  return statSync(p).isDirectory() ? (name === 'cjs' ? [] : walk(p)) : p.endsWith('.js') ? [p] : []
})

test('the ESM build has no extensionless deep imports of packages (node cannot resolve them)', () => {
  const bad = []
  const re = /(?:from|import)\s*\(?\s*['"]((?:@[\w.-]+\/)?[\w.-]+\/[^'"]+)['"]/g
  for (const file of walk('lib')) {
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(re)) {
      if (spec.startsWith('node:') || spec.startsWith('.')) continue
      const scoped = spec.startsWith('@')
      const parts = spec.split('/')
      const deep = parts.slice(scoped ? 2 : 1).join('/')
      if (!deep) continue
      if (!/\.(js|cjs|mjs|json|node|wasm)$/.test(spec) && !['fs/promises', 'stream/promises', 'timers/promises', 'dns/promises', 'util/types', 'path/posix', 'path/win32', 'readline/promises', 'stream/web', 'stream/consumers'].includes(spec)) bad.push(`${file}: ${spec}`)
    }
  }
  assert.deepEqual(bad, [])
})
