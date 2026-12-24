import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { useMultiFileAuthState, useSingleFileAuthState, makeCacheableSignalKeyStore, getDecryptionRetryReason, RetryReason } from '../../lib/Utils/index.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'lb-auth-'))

test('multi-file: writes are atomic, key files are private, a null value removes the file', async () => {
	const dir = join(tmp(), 'auth')
	const { state, saveCreds } = await useMultiFileAuthState(dir)
	await saveCreds()
	await state.keys.set({ session: { a: { x: 1 }, b: { y: 2 } } })
	assert.deepEqual(readdirSync(dir).sort(), ['creds.json', 'session-a.json', 'session-b.json'])
	assert.equal(statSync(join(dir, 'session-a.json')).mode & 0o777, 0o600)
	await state.keys.set({ session: { a: null } })
	assert.deepEqual(readdirSync(dir).sort(), ['creds.json', 'session-b.json'])
	assert.deepEqual(await state.keys.get('session', ['a', 'b']), { a: null, b: { y: 2 } })
	await state.keys.set({ session: { a: null } }) // removing a missing file is fine
})

test('multi-file: a corrupt creds.json is refused, never replaced by a new identity', async () => {
	const dir = tmp()
	writeFileSync(join(dir, 'creds.json'), '{ not json')
	await assert.rejects(useMultiFileAuthState(dir), /failed to read auth file/)
	assert.equal(readFileSync(join(dir, 'creds.json'), 'utf8'), '{ not json', 'the damaged file is left for you to inspect')
})

test('multi-file: a corrupt key file is treated as missing so only that device is rebuilt', async () => {
	const dir = tmp()
	const { state } = await useMultiFileAuthState(dir)
	writeFileSync(join(dir, 'session-bad.json'), '{ not json')
	assert.deepEqual(await state.keys.get('session', ['bad']), { bad: null })
})

test('single-file: saveCreds and flush put everything on disk, close empties the cache', async () => {
	const file = join(tmp(), 'auth.json')
	const auth = await useSingleFileAuthState(file)
	await auth.state.keys.set({ session: { a: { x: 1 } } })
	await auth.saveCreds()
	const saved = JSON.parse(readFileSync(file, 'utf8'))
	assert.ok(saved.creds); assert.ok(Object.keys(saved).some(k => k.startsWith('session')))
	assert.equal(statSync(file).mode & 0o777, 0o600)
	assert.deepEqual(readdirSync(join(file, '..')), ['auth.json'], 'no temporary file left behind')
	await auth.state.keys.set({ session: { a: null } })
	await auth.flush()
	assert.ok(!Object.keys(JSON.parse(readFileSync(file, 'utf8'))).some(k => k.startsWith('session')))
	await auth.close()
})

test('single-file: an unreadable file is refused instead of starting a fresh session', async () => {
	const file = join(tmp(), 'auth.json')
	writeFileSync(file, '{ not json')
	await assert.rejects(useSingleFileAuthState(file), /failed to read auth file/)
})

test('cacheable key store: the cache only follows what the store really saved, and a null deletes', async () => {
	const data = new Map()
	let failing = false
	const store = {
		get: async (type, ids) => Object.fromEntries(ids.filter(id => data.has(`${type}.${id}`)).map(id => [id, data.get(`${type}.${id}`)])),
		set: async d => {
			if (failing) throw new Error('disk full')
			for (const t in d) for (const id in d[t]) d[t][id] == null ? data.delete(`${t}.${id}`) : data.set(`${t}.${id}`, d[t][id])
		}
	}
	const cached = makeCacheableSignalKeyStore(store)
	await cached.set({ session: { a: { v: 1 } } })
	failing = true
	await assert.rejects(cached.set({ session: { a: { v: 2 } } }), /disk full/)
	failing = false
	assert.deepEqual(await cached.get('session', ['a']), { a: { v: 1 } }, 'the failed write did not reach the cache')
	await cached.set({ session: { a: null } })
	assert.deepEqual(await cached.get('session', ['a']), {}, 'a deleted key is gone from the cache too')
})

test('decryption failures map to the retry reason the sender needs', () => {
	assert.equal(getDecryptionRetryReason(new Error('Bad MAC')), RetryReason.SignalErrorBadMac)
	assert.equal(getDecryptionRetryReason(new Error('No matching sessions found for message')), RetryReason.SignalErrorBadMac)
	assert.equal(getDecryptionRetryReason(new Error('No session record')), RetryReason.SignalErrorNoSession)
	assert.equal(getDecryptionRetryReason(new Error('No SenderKeyRecord found for decryption')), RetryReason.SignalErrorNoSession)
	assert.equal(getDecryptionRetryReason(new Error('something else')), RetryReason.UnknownError)
	assert.equal(getDecryptionRetryReason(undefined), RetryReason.UnknownError)
})
