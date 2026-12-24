import { afterEach, expect, it, vi } from 'vitest'
import { HOSTED_MAX_AGE_MS } from '../src/availability.ts'

afterEach(() => {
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

async function audit(runs: object[], issues: object[] = []) {
	vi.useFakeTimers()
	vi.setSystemTime(now)
	vi.stubEnv('GITHUB_REPOSITORY', 'test/news')
	vi.stubEnv('GITHUB_TOKEN', 'mock')
	const filed: unknown[] = []
	vi.stubGlobal('fetch', (input: string, init: RequestInit) => {
		const url = new URL(input)
		const start = (Number(url.searchParams.get('page')) - 1) * pageSize
		if (init.method === 'POST') {
			filed.push(JSON.parse(String(init.body)))
			return Response.json({ html_url: 'mock' })
		}
		if (url.pathname.endsWith('/issues'))
			return Response.json(issues.slice(start, start + pageSize))
		if (url.pathname.endsWith('/runs')) {
			return Response.json({ workflow_runs: runs.slice(start, start + pageSize) })
		}
		return Response.json({ workflows: [workflow] })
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
})
