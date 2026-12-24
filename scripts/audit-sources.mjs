import { env, stdout } from 'node:process'
import { setTimeout as delay } from 'node:timers/promises'
import { HOSTED_MAX_AGE_MS } from '../src/availability.ts'
import { DAY, MINUTE } from '../src/time.ts'

const api = env.GITHUB_API_URL ?? 'https://api.github.com'
const repository = env.GITHUB_REPOSITORY ?? ''
const [owner, repo] = repository.split('/')
const token = env.GITHUB_TOKEN
const ISSUE_VISIBILITY_GRACE = MINUTE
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

async function request(path, init = {}) {
	const response = await fetch(`${api}${path}`, { ...init, headers: headers() })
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
	const confirmAt = Date.now() + ISSUE_VISIBILITY_GRACE
	let confirmed = false
	return {
		add: (id) => ids.add(id),
		async has(id) {
			if (!confirmed && !ids.has(id)) {
				const remaining = confirmAt - Date.now()
				if (remaining > 0) await delay(remaining)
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
	const name = workflow.name.replace(SOURCE_LABEL, '')
	const issue = await request(`/repos/${owner}/${repo}/issues`, {
		method: 'POST',
		body: JSON.stringify({
			title: `Remove the ${name} source (${id})`,
			body: issueBody({ id, name, workflow, failures, days: hidden.days }),
		}),
	})
	reported.add(id)
	stdout.write(`Filed ${issue.html_url} for ${id} after ${failures.length} failures\n`)
	return id
}

async function auditAll(entries, hidden, reported, index = 0) {
	const entry = entries[index]
	if (!entry) return []
	const id = await audit(entry, hidden, reported)
	const rest = await auditAll(entries, hidden, reported, index + 1)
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
const filed = await auditAll(sources, limit, open)
stdout.write(
	`Audited ${sources.length} sources against ${limit.days} days, filed ${filed.length} issues\n`
)
