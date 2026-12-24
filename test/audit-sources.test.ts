import { setTimeout as delay } from 'node:timers/promises'
import { afterEach, expect, it, vi } from 'vitest'
import { HOSTED_MAX_AGE_MS } from '../src/availability.ts'

vi.mock('node:timers/promises', () => ({ setTimeout: vi.fn() }))

afterEach(() => {
	vi.clearAllMocks()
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
		if (init.method === 'POST') {
			filed.push(JSON.parse(String(init.body)))
			return Response.json({ html_url: 'mock' })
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
	expect(delay).not.toHaveBeenCalled()
})

it('skips a removal issue that only becomes visible on the second read', async () => {
	const first = Array.from({ length: pageSize }, () => ({ title, pull_request: {} }))
	expect(await audit([old], [], [...first, { title }])).toEqual([])
	expect(delay).toHaveBeenCalledWith(60_000)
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
	expect(delay).toHaveBeenCalledTimes(1)
})
