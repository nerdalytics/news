import { createRequire } from 'node:module'
import { expect, test } from 'vitest'
import { parents, patchedVersion, prune, verifyLock } from '../scripts/security-overrides.mjs'

test('selects the latest stable fix in the lowest available patched major', () => {
	const releases = ['1.0.0', '2.1.0', '2.2.0-beta.1', '3.1.0', '3.0.0', '4.0.0']
	expect(patchedVersion('2.0.0', '2.0.0 - 2.1.0', releases)).toBe('3.1.0')
	expect(patchedVersion('2.0.0', '2.0.0', releases)).toBe('2.1.0')
	expect(() => patchedVersion('2.0.0', '>=2', releases)).toThrow('No stable upgrade')
})

test('scopes an override to the exact chain below a pinned tool', () => {
	const tools = { tool: '1.0.0' }
	const parent = { type: 'prod', from: { name: 'tool', version: '1.0.0' } }
	const client = { type: 'prod', from: { name: 'client', version: '2.0.0', dependents: [parent] } }
	const leaf = { name: 'leaf', version: '1.1.0', dependents: [client] }
	expect(parents(leaf, tools)).toEqual(['tool@1.0.0', 'client@2.0.0'])
	expect(() => parents({ ...leaf, dependents: [parent, client] }, tools)).toThrow('Review')
	expect(() => parents(parent.from, tools)).toThrow('direct dependencies')
})

test('prunes obsolete parent selectors without dropping adjacent rules', () => {
	const rules = {
		'tool@1.0.0': { 'client@2.0.0': { leaf: '1.2.0' }, glob: '3.0.0' },
		other: '2.0.0',
	}
	prune(rules, new Set(['tool@1.0.0']))
	expect(rules).toEqual({ 'tool@1.0.0': { glob: '3.0.0' }, other: '2.0.0' })
	prune(rules, new Set())
	expect(rules).toEqual({ other: '2.0.0' })
})

test('rejects a parent downgrade, unrelated changes and untrusted downloads', () => {
	const before = { client: { version: '2.3.1' }, qs: { version: '6.15.1' } }
	const qs = {
		version: '6.17.2',
		dev: true,
		integrity: 'sha512-test',
		resolved: 'https://registry.npmjs.org/qs/-/qs-6.17.2.tgz',
	}
	const changes = new Map([['qs', qs.version]])
	verifyLock(before, { ...before, qs }, changes)
	expect(() => verifyLock(before, { client: { version: '2.3.0' }, qs }, changes)).toThrow(
		'downgrade'
	)
	expect(() => verifyLock(before, { client: { version: '2.3.2' }, qs }, changes)).toThrow(
		'Unexpected'
	)
	expect(() =>
		verifyLock(before, { ...before, qs: { ...qs, resolved: 'file:qs' } }, changes)
	).toThrow('Unverified')
})

test('Stryker can match source paths and serialize repeated query parameters', () => {
	const fromCore = createRequire(import.meta.resolve('@stryker-mutator/core'))
	const { minimatch } = fromCore('minimatch')
	const { getUrl } = fromCore('typed-rest-client/Util')
	expect(minimatch('src/a.ts', 'src/**/*.ts')).toBe(true)
	expect(getUrl('https://example.test', undefined, { params: { tags: ['a b', 'c'] } })).toBe(
		'https://example.test?tags=a%20b&tags=c'
	)
})
