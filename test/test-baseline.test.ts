import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, expect, it } from 'vitest'

const script = resolve(import.meta.dirname, '../scripts/test-baseline.mjs')
const initial = {
	mutation: 60,
	coverage: { lines: 95, statements: 90, functions: 91, branches: 80 },
}
let cwd: string

function write(file: string, value: unknown) {
	writeFileSync(join(cwd, file), JSON.stringify(value))
}

function baseline() {
	return JSON.parse(readFileSync(join(cwd, 'test-baseline.json'), 'utf8'))
}

function run(actions = false, base = '') {
	return spawnSync(process.execPath, [script], {
		cwd,
		encoding: 'utf8',
		env: { ...process.env, GITHUB_ACTIONS: String(actions), TEST_BASE_SHA: base },
	})
}

beforeEach(() => {
	cwd = mkdtempSync(join(tmpdir(), 'news-baseline-'))
	mkdirSync(join(cwd, 'reports/mutation'), { recursive: true })
	mkdirSync(join(cwd, 'coverage'))
	write('test-baseline.json', initial)
	const mutants = ['Killed', 'Killed', 'NoCoverage'].map((status) => ({ status }))
	write('reports/mutation/mutation.json', { files: { 'feed.ts': { mutants } } })
	write('coverage/coverage-summary.json', {
		total: {
			lines: { pct: 96.01 },
			statements: { pct: 90 },
			functions: { pct: 91 },
			branches: { pct: 80 },
		},
	})
})

afterEach(() => rmSync(cwd, { recursive: true, force: true }))

it('preserves the full Stryker score, includes uncovered mutants and accepts a repeat run', () => {
	expect(run().status).toBe(0)
	expect(baseline()).toEqual({
		mutation: (2 / 3) * 100,
		coverage: { ...initial.coverage, lines: 96.01 },
	})
	expect(run(true).status).toBe(0)
})

it('requires improved scores to be committed before merging', () => {
	const result = run(true)
	expect(result.status).toBe(1)
	expect(result.stderr).toContain('commit the updated test-baseline.json')
	expect(baseline()).toEqual(initial)
})

it('rejects a branch coverage drop even when other scores improve', () => {
	const higher = { ...initial, coverage: { ...initial.coverage, branches: 80.01 } }
	write('test-baseline.json', higher)
	expect(run().stderr).toContain('branches fell')
	expect(baseline()).toEqual(higher)
})

it('rejects a lower committed mutation score even when the reports match it', () => {
	const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
	git('init', '--quiet')
	write('test-baseline.json', { ...initial, mutation: 70 })
	git('add', 'test-baseline.json')
	const base = git('write-tree')
	write('test-baseline.json', initial)
	expect(run().status).toBe(0)
	expect(run(true, base).stderr).toContain('mutation fell')
})

it.each(['Timeout', 'RuntimeError', 'Pending'])('refuses to raise the floor on %s', (status) => {
	write('reports/mutation/mutation.json', { files: { 'feed.ts': { mutants: [{ status }] } } })
	expect(run().stderr).toContain('before updating the baseline')
	expect(baseline()).toEqual(initial)
})
