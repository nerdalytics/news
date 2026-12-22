import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { env, stdout } from 'node:process'

const requireFromStryker = createRequire(import.meta.resolve('@stryker-mutator/core'))
const { calculateMetrics } = requireFromStryker('mutation-testing-metrics')

const path = 'test-baseline.json'
const metrics = ['lines', 'statements', 'functions', 'branches']
const read = (file) => JSON.parse(readFileSync(file, 'utf8'))

function baseRevision(sha) {
	const git = (...args) => execFileSync('git', args, { encoding: 'utf8' })
	if (sha && git('ls-tree', sha, '--', path)) return JSON.parse(git('show', `${sha}:${path}`))
}

function measured() {
	const { files } = read('reports/mutation/mutation.json')
	const { mutationScore, pending, totalInvalid, timeout } = calculateMetrics(files).metrics
	if (pending || totalInvalid || timeout) {
		throw new Error(
			'Resolve incomplete, invalid or timed-out mutations before updating the baseline.'
		)
	}
	const { total } = read('coverage/coverage-summary.json')
	const coverage = Object.fromEntries(metrics.map((name) => [name, total[name].pct]))
	return { mutation: mutationScore, coverage }
}

function improved(previous, current) {
	const changes = []
	for (const name of ['mutation', ...metrics]) {
		const before = name === 'mutation' ? previous.mutation : previous.coverage[name]
		const after = name === 'mutation' ? current.mutation : current.coverage[name]
		if (![before, after].every((n) => Number.isFinite(n) && n >= 0 && n <= 100)) {
			throw new Error(`Invalid or missing ${name} percentage`)
		}
		if (after < before) throw new Error(`${name} fell from ${before}% to ${after}%`)
		if (after > before) changes.push(`${name} rose from ${before}% to ${after}%`)
	}
	return changes
}

const baseline = read(path)
const base = baseRevision(env.TEST_BASE_SHA)
if (base) improved(base, baseline)
const result = measured()
const gains = improved(baseline, result)
if (gains.length) {
	stdout.write(`${gains.join('\n')}\n`)
	if (env.GITHUB_ACTIONS === 'true') {
		throw new Error(`Run npm run ci locally and commit the updated ${path}`)
	}
	writeFileSync(path, `${JSON.stringify(result, null, '\t')}\n`)
	stdout.write(`Include ${path} in your commit to preserve these gains.\n`)
}
