import { afterEach, expect, it, vi } from 'vitest'
import { HOSTED_MAX_AGE_MS } from '../src/availability.ts'

const labels = new Map<string, string>()
let issueState = 'open'

let loseResponse = false
let posts = 0
let savedBody = ''

afterEach(() => {
	incomplete = false
	author = bot
	failClose = false
	failDelete = false
	extraPaths = []
	comments = []
	reason = ''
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
	workflows = [workflow],
	paths = workflows.map((item) => item.path)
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
		if (url.pathname.includes('/git/trees/')) {
			return Response.json({
				truncated: incomplete,
				tree: ['README.md', ...paths, ...extraPaths].map((path) => ({ path })),
			})
		}
		if (url.pathname.endsWith('/labels') && !init.method) {
			return Response.json([...labels].map(([name, description]) => ({ name, description })))
		}
		if (url.pathname.endsWith('/comments')) {
			if (!init.method) return Response.json(comments)
			comments.push({ body: JSON.parse(String(init.body)).body, user: { login: bot } })
			return Response.json({ id: 1 })
		}
		if (url.pathname.includes('/labels/') && init.method === 'DELETE') {
			if (failDelete) return new Response(null, { status: 503 })
			labels.delete(label)
			return new Response(null, { status: 204 })
		}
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
			if (init.method === 'PATCH') {
				if (failClose) return new Response(null, { status: 503 })
				const update = JSON.parse(String(init.body))
				issueState = update.state
				reason = update.state_reason
			}
			return Response.json({
				number: Number(label),
				state: issueState,
				user: { login: author },
				body: savedBody,
				labels: [{ name: auditLabel }],
				created_at: new Date(now - 1000).toISOString(),
			})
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

const auditLabel = 'hosted-audit-example'
const success = {
	conclusion: 'success',
	created_at: new Date(now).toISOString(),
	html_url: 'https://github.com/test/news/actions/runs/42',
}
const bot = 'github-actions[bot]'
let author = bot
let incomplete = false
let failClose = false
let failDelete = false
let extraPaths: string[] = []
let comments: { body: string; user: { login: string } }[] = []
let reason = ''

async function reported() {
	await audit([old])
	vi.resetModules()
}

it('links the recovery, closes as completed, removes the label and permits another incident', async () => {
	await reported()
	await audit([success, old])
	expect(comments).toHaveLength(1)
	expect(comments[0]?.body).toContain(success.html_url)
	expect(issueState).toBe('closed')
	expect(reason).toBe('completed')
	expect(labels.size).toBe(0)
	vi.resetModules()
	expect(await audit([old])).toHaveLength(1)
})

it('resumes after interrupted closure and deletion without duplicating comments', async () => {
	await reported()
	failClose = true
	await expect(audit([success])).rejects.toThrow('HTTP 503')
	expect(labels.size).toBe(1)
	vi.resetModules()
	failClose = false
	failDelete = true
	await expect(audit([success])).rejects.toThrow('HTTP 503')
	expect(issueState).toBe('closed')
	vi.resetModules()
	failDelete = false
	await audit([success])
	expect(comments).toHaveLength(1)
	expect(labels.size).toBe(0)
})

it('preserves a human issue even if a recorded label points at it', async () => {
	await reported()
	author = 'maintainer'
	await audit([success])
	expect(comments).toEqual([])
	expect(issueState).toBe('open')
	expect(labels.size).toBe(1)
})

it('ignores inconclusive runs and successes older than the issue', async () => {
	await reported()
	await audit([{ conclusion: 'cancelled' }, { conclusion: 'skipped' }, { conclusion: 'neutral' }])
	vi.resetModules()
	await audit([{ ...success, created_at: old.created_at }])
	expect(labels.size).toBe(1)
	expect(comments).toEqual([])
})

it('retires a removed source despite stale workflow history and keeps unrelated labels', async () => {
	await reported()
	labels.set('hosted-audit-manual', 'maintainer label')
	labels.set('bug', 'general')
	await audit([old], [], [], [workflow], [])
	expect(labels.has(auditLabel)).toBe(false)
	expect(labels.size).toBe(2)
	expect(posts).toBe(1)
	expect(comments[0]?.body).toContain('removed')
})

it('does not treat missing Actions results or an adapter without a workflow as removal', async () => {
	await reported()
	extraPaths = [workflow.path]
	await audit([], [], [], [])
	vi.resetModules()
	extraPaths = ['scripts/hosted/sources/example.mjs']
	await audit([], [], [], [])
	expect(labels.size).toBe(1)
	expect(comments).toEqual([])
})

it('removes an orphaned pending record even when no issue was created', async () => {
	labels.set(auditLabel, 'Hosted audit pending 952ed457-4bfc-41e9-82cc-de813357a8c9')
	await audit([], [], [], [])
	expect(labels.size).toBe(0)
	expect(comments).toEqual([])
})

it('does not retire any records when the repository tree is truncated', async () => {
	await reported()
	incomplete = true
	await expect(audit([], [], [], [])).rejects.toThrow('Incomplete source inventory')
	expect(labels.size).toBe(1)
	expect(comments).toEqual([])
})

it('looks past a full page of cancelled runs for a successful fetch', async () => {
	await reported()
	const cancelled = Array.from({ length: pageSize }, () => ({ conclusion: 'cancelled' }))
	await audit([...cancelled, success])
	expect(issueState).toBe('closed')
	expect(labels.size).toBe(0)
})

it('does not close a proposal after another failure follows an older success', async () => {
	await reported()
	await audit([recent, success])
	expect(issueState).toBe('open')
	expect(labels.size).toBe(1)
})
