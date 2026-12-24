import { randomUUID } from 'node:crypto'
import { env, stdout } from 'node:process'
import { HOSTED_MAX_AGE_MS } from '../src/availability.ts'
import { DAY } from '../src/time.ts'

const api = env.GITHUB_API_URL ?? 'https://api.github.com'
const repository = env.GITHUB_REPOSITORY ?? ''
const [owner, repo] = repository.split('/')
const token = env.GITHUB_TOKEN
const PER_PAGE = 100
const SOURCE_WORKFLOW = /^\.github\/workflows\/source-([a-z0-9-]+)\.ya?ml$/
const REMOVAL_ISSUE = /^Remove the .+ source \(([a-z0-9-]+)\)$/
const SOURCE_LABEL = /^Source: /

function headers() {
	return {
		accept: 'application/vnd.github+json',
		authorization: `Bearer ${token}`,
		'content-type': 'application/json',
		'user-agent': `audit-sources (+https://github.com/${repository})`,
		'x-github-api-version': '2022-11-28',
	}
}

async function request(path, init = {}, allowMissing = false) {
	const response = await fetch(`${api}${path}`, { ...init, headers: headers() })
	if (allowMissing && response.status === 404) return null
	if (!response.ok) throw new Error(`${path} answered HTTP ${response.status}`)
	return response.json()
}

async function collect(path, select, page = 1) {
	const items = select(await request(`${path}&page=${page}`))
	if (items.length < PER_PAGE) return items
	const rest = await collect(path, select, page + 1)
	return items.concat(rest)
}

async function consecutiveFailures(path, page = 1) {
	const runs = (await request(`${path}&page=${page}`)).workflow_runs
	const completed = runs.filter(
		(run) => run.conclusion && run.conclusion !== 'cancelled' && run.conclusion !== 'skipped'
	)
	const end = completed.findIndex((run) => run.conclusion !== 'failure')
	const all = end === -1 ? completed : completed.slice(0, end)
	if (end !== -1 || runs.length < PER_PAGE) return all
	const rest = await consecutiveFailures(path, page + 1)
	return all.concat(rest)
}

function issueBody({ id, name, workflow, failures, days }) {
	const first = failures.at(-1)
	const latest = failures.at(0)
	return [
		`${name} (\`${id}\`) has failed ${failures.length} times in a row since ${first.created_at}.`,
		'',
		`- Workflow: [${workflow.name}](${workflow.html_url})`,
		`- First failure: ${first.html_url}`,
		`- Latest failure: ${latest.html_url}`,
		`- The reader hides a hosted source whose feed is older than ${days} days, as in src/availability.ts.`,
		'',
		'Remove the source by deleting:',
		'',
		`- \`.github/workflows/source-${id}.yml\``,
		`- \`scripts/hosted/sources/${id}.mjs\``,
		`- the \`${id}\` entry in \`src/sources/index.ts\``,
		`- \`taglines.${id}\` in \`src/i18n/*.json\``,
		`- the \`${id}\` probe in \`test/hosted-probes.test.ts\``,
		'',
		`The \`data-${id}\` branch keeps the last feed and can be deleted separately.`,
	].join('\n')
}

const root = `/repos/${owner}/${repo}`
const RECORDED = /^Hosted audit issue #([1-9]\d*)$/
const PENDING = /^Hosted audit pending ([a-f0-9-]{36})$/

function marker(key) {
	return `<!-- hosted-audit:${key} -->`
}

async function remember(label, number) {
	if (!Number.isSafeInteger(number) || number < 1) throw new Error('Missing audit issue number')
	await request(`${root}/labels/${label}`, {
		method: 'PATCH',
		body: JSON.stringify({ description: `Hosted audit issue #${number}` }),
	})
}

async function previousIssue(label, description) {
	const number = RECORDED.exec(description)?.[1]
	if (number) return request(`${root}/issues/${number}`)
	const key = PENDING.exec(description)?.[1]
	if (!key) throw new Error(`Unexpected label description for ${label}`)
	const issues = await collect(
		`${root}/issues?state=all&labels=${label}&per_page=${PER_PAGE}`,
		(body) => body
	)
	const match = issues.find((issue) => !issue.pull_request && issue.body?.includes(marker(key)))
	if (!match)
		throw new Error(`${label} is pending. Check for an interrupted issue creation before retrying.`)
	await remember(label, match.number)
	return match
}

async function reserve(id) {
	const label = `hosted-audit-${id}`
	const path = `${root}/labels/${label}`
	const current = await request(path, {}, true)
	if (current) {
		const issue = await previousIssue(label, current.description)
		if (issue.state === 'open') {
			stdout.write(`${id} already tracked by #${issue.number}\n`)
			return null
		}
		if (issue.state !== 'closed') throw new Error(`Unknown issue state for ${label}`)
	}
	const key = randomUUID()
	const description = `Hosted audit pending ${key}`
	await request(current ? path : `${root}/labels`, {
		method: current ? 'PATCH' : 'POST',
		body: JSON.stringify(current ? { description } : { name: label, color: '57606a', description }),
	})
	return { label, key }
}

async function readRemovalIssues(ids) {
	const issues = await collect(
		`/repos/${owner}/${repo}/issues?state=open&per_page=${PER_PAGE}`,
		(body) => body
	)
	for (const issue of issues) {
		if (issue.pull_request) continue
		const id = REMOVAL_ISSUE.exec(issue.title)?.[1]
		if (id) ids.add(id)
	}
}

async function removalIssues() {
	const ids = new Set()
	await readRemovalIssues(ids)
	let confirmed = false
	return {
		add: (id) => ids.add(id),
		async has(id) {
			if (!confirmed && !ids.has(id)) {
				await readRemovalIssues(ids)
				confirmed = true
			}
			return ids.has(id)
		},
	}
}

async function audit(entry, hidden, reported) {
	const { workflow, id } = entry
	const path = `/repos/${owner}/${repo}/actions/workflows/${workflow.id}/runs?status=completed&per_page=${PER_PAGE}`
	const failures = await consecutiveFailures(path)
	if (failures.length === 0) return null
	if (Date.now() - Date.parse(failures.at(-1).created_at) < hidden.ms) return null
	if (await reported.has(id)) {
		stdout.write(`${id} already has an open removal issue\n`)
		return null
	}
	const reservation = await reserve(id)
	if (!reservation) return null
	const { label, key } = reservation
	const name = workflow.name.replace(SOURCE_LABEL, '')
	const issue = await request(`/repos/${owner}/${repo}/issues`, {
		method: 'POST',
		body: JSON.stringify({
			title: `Remove the ${name} source (${id})`,
			labels: [label],
			body: [issueBody({ id, name, workflow, failures, days: hidden.days }), marker(key)].join(
				'\n\n'
			),
		}),
	})
	await remember(label, issue.number)
	reported.add(id)
	stdout.write(`Filed ${issue.html_url} for ${id} after ${failures.length} failures\n`)
	return id
}

async function auditAll(entries, hidden, reported, errors, index = 0) {
	const entry = entries[index]
	if (!entry) return []
	let id
	try {
		id = await audit(entry, hidden, reported)
	} catch (error) {
		errors.push(new Error(`${entry.id}: ${error.message}`, { cause: error }))
	}
	const rest = await auditAll(entries, hidden, reported, errors, index + 1)
	return id ? [id].concat(rest) : rest
}

if (!owner || !repo || !token) throw new Error('Set GITHUB_REPOSITORY and GITHUB_TOKEN')

const limit = { days: HOSTED_MAX_AGE_MS / DAY, ms: HOSTED_MAX_AGE_MS }
const workflows = await collect(
	`/repos/${owner}/${repo}/actions/workflows?per_page=${PER_PAGE}`,
	(body) => body.workflows
)
const sources = workflows
	.map((workflow) => ({ workflow, id: SOURCE_WORKFLOW.exec(workflow.path)?.[1] }))
	.filter((source) => source.id)
const open = await removalIssues()
const auditErrors = []
const filed = await auditAll(sources, limit, open, auditErrors)
if (auditErrors.length)
	throw new AggregateError(auditErrors, auditErrors.map((error) => error.message).join('\n'))
stdout.write(
	`Audited ${sources.length} sources against ${limit.days} days, filed ${filed.length} issues\n`
)
