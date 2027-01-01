import { afterEach, vi } from 'vitest'
import { HOSTED_MAX_AGE_MS } from '../src/availability.ts'

const bot = 'github-actions[bot]'
const now = Date.UTC(2026, 11, 24)
export const pageSize = 100
export const title = 'Remove the Example source (example)'
export const workflow = {
	id: 1,
	name: 'Source: Example',
	path: '.github/workflows/source-example.yml',
}
export const auditLabel = 'hosted-audit-example'
export const old = {
	conclusion: 'failure',
	created_at: new Date(now - HOSTED_MAX_AGE_MS).toISOString(),
}
export const recent = { conclusion: 'failure', created_at: new Date(now).toISOString() }
export const success = {
	conclusion: 'success',
	created_at: new Date(now).toISOString(),
	html_url: 'https://github.com/test/news/actions/runs/42',
}

class Repository {
	readonly labels = new Map<string, string>()
	issueState = 'open'
	loseResponse: boolean = false
	posts = 0
	savedBody = ''
	author = bot
	incomplete: boolean = false
	failClose: boolean = false
	failDelete: boolean = false
	extraPaths: string[] = []
	comments: { body: string; user: { login: string } }[] = []
	reason = ''
}

export const github = new Repository()

afterEach(() => {
	Object.assign(github, new Repository())
	vi.unstubAllGlobals()
	vi.unstubAllEnvs()
	vi.useRealTimers()
	vi.resetModules()
})

function tree(paths: string[]) {
	return Response.json({
		truncated: github.incomplete,
		tree: ['README.md', ...paths, ...github.extraPaths].map((path) => ({ path })),
	})
}

function labels(init: RequestInit) {
	if (!init.method)
		return Response.json(
			[...github.labels].map(([key, value]) => ({ name: key, description: value }))
		)
	const { name, description } = JSON.parse(String(init.body))
	if (github.labels.has(name)) return new Response(null, { status: 422 })
	github.labels.set(name, description)
	return Response.json({ name, description })
}

function label(name: string, init: RequestInit) {
	if (init.method === 'DELETE') {
		if (github.failDelete) return new Response(null, { status: 503 })
		github.labels.delete(name)
		return new Response(null, { status: 204 })
	}
	if (!github.labels.has(name)) return new Response(null, { status: 404 })
	if (init.method === 'PATCH') github.labels.set(name, JSON.parse(String(init.body)).description)
	return Response.json({ description: github.labels.get(name) })
}

function comments(init: RequestInit) {
	if (!init.method) return Response.json(github.comments)
	github.comments.push({ body: JSON.parse(String(init.body)).body, user: { login: bot } })
	return Response.json({ id: 1 })
}

function issue(number: number, init: RequestInit) {
	if (init.method === 'PATCH') {
		if (github.failClose) return new Response(null, { status: 503 })
		const update = JSON.parse(String(init.body))
		github.issueState = update.state
		github.reason = update.state_reason
	}
	return Response.json({
		number,
		state: github.issueState,
		user: { login: github.author },
		body: github.savedBody,
		labels: [{ name: auditLabel }],
		created_at: new Date(now - 1000).toISOString(),
	})
}

function createIssue(init: RequestInit, filed: unknown[]) {
	github.posts++
	const data = JSON.parse(String(init.body))
	github.savedBody = data.body
	if (github.loseResponse) throw new Error('lost response')
	filed.push(data)
	return Response.json({ html_url: 'mock', number: github.posts })
}

function issuePages(issues: object[], refreshed: object[] | null) {
	let reads = 0
	return (start: number) => {
		if (start === 0) reads++
		const page = reads === 1 ? issues : refreshed
		if (!page) return new Response(null, { status: 503 })
		return Response.json(page.slice(start, start + pageSize))
	}
}

export async function audit(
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
	const listIssues = issuePages(issues, refreshed)
	vi.stubGlobal('fetch', (input: string, init: RequestInit) => {
		const { pathname, searchParams } = new URL(input)
		const start = (Number(searchParams.get('page')) - 1) * pageSize
		const key = pathname.slice(pathname.lastIndexOf('/') + 1)
		if (pathname.includes('/git/trees/')) return tree(paths)
		switch (key) {
			case 'labels':
				return labels(init)
			case 'comments':
				return comments(init)
			case 'issues':
				return init.method === 'POST' ? createIssue(init, filed) : listIssues(start)
			case 'runs':
				return Response.json({ workflow_runs: runs.slice(start, start + pageSize) })
		}
		if (pathname.includes('/labels/')) return label(key, init)
		if (pathname.includes('/issues/')) return issue(Number(key), init)
		return Response.json({ workflows })
	})
	await import('../scripts/audit-sources.mjs')
	return filed
}
