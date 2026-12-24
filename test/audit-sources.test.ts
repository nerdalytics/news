import { afterEach, expect, it, vi } from 'vitest'
import { HOSTED_MAX_AGE_MS } from '../src/availability.ts'

const labels = new Map<string, string>()
let issueState = 'open'

let loseResponse = false
let posts = 0
let savedBody = ''

afterEach(() => {
	loseResponse = false
	posts = 0
	savedBody = ''
	labels.clear()
	issueState = 'open'
	vi.unstubAllGlobals()
	vi.unstubAllEnvs()
	vi.useRealTimers()
	vi.resetModules()
})

const title = 'Remove the Example source (example)'
const workflow = { id: 1, name: 'Source: Example', path: '.github/workflows/source-example.yml' }
const pageSize = 100
const now = Date.UTC(2026, 11, 24)
const old = { conclusion: 'failure', created_at: new Date(now - HOSTED_MAX_AGE_MS).toISOString() }
const recent = { conclusion: 'failure', created_at: new Date(now).toISOString() }

async function audit(
	runs: object[],
	issues: object[] = [],
	refreshed: object[] | null = issues,
	workflows = [workflow]
) {
	vi.useFakeTimers()
	vi.setSystemTime(now)
	vi.stubEnv('GITHUB_REPOSITORY', 'test/news')
	vi.stubEnv('GITHUB_TOKEN', 'mock')
	const filed: unknown[] = []
	let reads = 0
	vi.stubGlobal('fetch', (input: string, init: RequestInit) => {
		const url = new URL(input)
		const start = (Number(url.searchParams.get('page')) - 1) * pageSize
		const label = url.pathname.split('/').at(-1)!
		if (url.pathname.endsWith('/labels')) {
			const { name, description } = JSON.parse(String(init.body))
			if (labels.has(name)) return new Response(null, { status: 422 })
			labels.set(name, description)
			return Response.json({ name, description })
		}
		if (url.pathname.includes('/labels/')) {
			if (!labels.has(label)) return new Response(null, { status: 404 })
			if (init.method === 'PATCH') labels.set(label, JSON.parse(String(init.body)).description)
			return Response.json({ description: labels.get(label) })
		}
		if (url.pathname.includes('/issues/')) {
			return Response.json({ number: Number(label), state: issueState })
		}
		if (init.method === 'POST') {
			posts++
			savedBody = JSON.parse(String(init.body)).body
			if (loseResponse) throw new Error('lost response')
			filed.push(JSON.parse(String(init.body)))
			return Response.json({ html_url: 'mock', number: posts })
		}
		if (url.pathname.endsWith('/issues')) {
			if (start === 0) reads++
			const page = reads === 1 ? issues : refreshed
			if (!page) return new Response(null, { status: 503 })
			return Response.json(page.slice(start, start + pageSize))
		}
		if (url.pathname.endsWith('/runs')) {
			return Response.json({ workflow_runs: runs.slice(start, start + pageSize) })
		}
		return Response.json({ workflows })
	})
	await import('../scripts/audit-sources.mjs')
	return filed
}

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
	expect(labels.size).toBe(0)
})

it('skips a removal issue that only becomes visible on the second read', async () => {
	const first = Array.from({ length: pageSize }, () => ({ title, pull_request: {} }))
	expect(await audit([old], [], [...first, { title }])).toEqual([])
	expect(labels.size).toBe(0)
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
	expect(labels.size).toBe(2)
})

it('suppresses an immediate retry even when every issue list stays empty', async () => {
	expect(await audit([old])).toHaveLength(1)
	vi.resetModules()
	expect(await audit([old])).toEqual([])
})

it('does not post again after losing the create response', async () => {
	loseResponse = true
	await expect(audit([old])).rejects.toThrow('lost response')
	vi.resetModules()
	await expect(audit([old])).rejects.toThrow(/pending/)
	expect(posts).toBe(1)
})

it('allows a new proposal after the recorded issue closes', async () => {
	await audit([old])
	issueState = 'closed'
	vi.resetModules()
	expect(await audit([old])).toHaveLength(1)
	expect(labels.get('hosted-audit-example')).toBe('Hosted audit issue #2')
})

it('leaves unrelated labels untouched', async () => {
	labels.set('hosted-audit-example', 'maintainer label')
	await expect(audit([old])).rejects.toThrow('Unexpected label')
	expect(posts).toBe(0)
})

it('repairs a pending reservation once the matching issue becomes visible', async () => {
	loseResponse = true
	await expect(audit([old])).rejects.toThrow('lost response')
	vi.resetModules()
	loseResponse = false
	const recovered = { number: 123, state: 'open', body: savedBody, title: 'Edited title' }
	expect(await audit([old], [recovered])).toEqual([])
	expect(labels.get('hosted-audit-example')).toBe('Hosted audit issue #123')
	expect(posts).toBe(1)
})

it('continues checking other sources when one reservation needs attention', async () => {
	labels.set('hosted-audit-example', 'maintainer label')
	const other = { id: 2, name: 'Source: Other', path: '.github/workflows/source-other.yml' }
	await expect(audit([old], [], [], [workflow, other])).rejects.toThrow('Unexpected label')
	expect(labels.get('hosted-audit-other')).toBe('Hosted audit issue #1')
})
