import { expect, it, vi } from 'vitest'
import { audit, github, old, pageSize, recent, title, workflow } from './audit-github.ts'

const pending = /pending/

it('counts failures across pages and ignores a pull request with the same title', async () => {
	const skipped = Array.from({ length: pageSize - 2 }, () => ({ conclusion: 'skipped' }))
	const runs = [recent, ...skipped, { conclusion: 'cancelled' }, old]
	expect(await audit(runs, [{ title, pull_request: {} }])).toEqual([
		expect.objectContaining({ title, body: expect.stringContaining('failed 2 times') }),
	])
})

it('finds an existing issue beyond a full page containing pull requests', async () => {
	const first = Array.from({ length: pageSize }, () => ({ title, pull_request: {} }))
	expect(await audit([old], [...first, { title }])).toEqual([])
})

it('stops at a successful run before an older failure', async () => {
	expect(await audit([recent, { conclusion: 'success' }, old])).toEqual([])
	expect(github.labels.size).toBe(0)
})

it('skips a removal issue that only becomes visible on the second read', async () => {
	const first = Array.from({ length: pageSize }, () => ({ title, pull_request: {} }))
	expect(await audit([old], [], [...first, { title }])).toEqual([])
	expect(github.labels.size).toBe(0)
})

it('stops before filing when the confirmation read fails', async () => {
	await expect(audit([old], [], null)).rejects.toThrow('HTTP 503')
})

it('shares the confirmation read and remembers issues filed during this audit', async () => {
	const other = { id: 2, name: 'Source: Other', path: '.github/workflows/source-other.yml' }
	const filed = await audit([old], [], [], [workflow, other, workflow])
	expect(filed).toEqual([
		expect.objectContaining({ title }),
		expect.objectContaining({ title: 'Remove the Other source (other)' }),
	])
	expect(github.labels.size).toBe(2)
})

it('suppresses an immediate retry even when every issue list stays empty', async () => {
	expect(await audit([old])).toHaveLength(1)
	vi.resetModules()
	expect(await audit([old])).toEqual([])
})

it('does not post again after losing the create response', async () => {
	github.loseResponse = true
	await expect(audit([old])).rejects.toThrow('lost response')
	vi.resetModules()
	await expect(audit([old])).rejects.toThrow(pending)
	expect(github.posts).toBe(1)
})

it('allows a new proposal after the recorded issue closes', async () => {
	await audit([old])
	github.issueState = 'closed'
	vi.resetModules()
	expect(await audit([old])).toHaveLength(1)
	expect(github.labels.get('hosted-audit-example')).toBe('Hosted audit issue #2')
})

it('leaves unrelated labels untouched', async () => {
	github.labels.set('hosted-audit-example', 'maintainer label')
	await expect(audit([old])).rejects.toThrow('Unexpected label')
	expect(github.posts).toBe(0)
})

it('repairs a pending reservation once the matching issue becomes visible', async () => {
	github.loseResponse = true
	await expect(audit([old])).rejects.toThrow('lost response')
	vi.resetModules()
	github.loseResponse = false
	const recovered = { number: 123, state: 'open', body: github.savedBody, title: 'Edited title' }
	expect(await audit([old], [recovered])).toEqual([])
	expect(github.labels.get('hosted-audit-example')).toBe('Hosted audit issue #123')
	expect(github.posts).toBe(1)
})

it('continues checking other sources when one reservation needs attention', async () => {
	github.labels.set('hosted-audit-example', 'maintainer label')
	const other = { id: 2, name: 'Source: Other', path: '.github/workflows/source-other.yml' }
	await expect(audit([old], [], [], [workflow, other])).rejects.toThrow('Unexpected label')
	expect(github.labels.get('hosted-audit-other')).toBe('Hosted audit issue #1')
})
