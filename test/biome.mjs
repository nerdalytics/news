import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

import { execPath } from 'node:process'
import { after, before, test } from 'node:test'
import {
	badCopy,
	expectedFindings,
	hosted,
	inputImports,
	invalid,
	pluginFiles,
	unchecked,
} from './biome/fixtures.mjs'

const infoMessage = /informational diagnostics/
const pluginError = /errored/

const dir = mkdtempSync(join(tmpdir(), 'thenews-lint-'))
function file(path, data) {
	const target = join(dir, path)
	mkdirSync(dirname(target), { recursive: true })
	writeFileSync(target, data)
}
function lint(...args) {
	const run = spawnSync(
		execPath,
		[
			resolve('node_modules/@biomejs/biome/bin/biome'),
			'lint',
			'--error-on-warnings',
			'--max-diagnostics=none',
			'--reporter=json',
			...args,
		],
		{ cwd: dir, encoding: 'utf8' }
	)
	if (run.status !== 1)
		throw new Error(`Expected Biome to reject the fixture, got ${run.status}. ${run.stderr}`)
	const { diagnostics } = JSON.parse(run.stdout)
	return diagnostics
}

after(() => rmSync(dir, { recursive: true, force: true }))
const config = JSON.parse(readFileSync('biome.json', 'utf8'))
config.vcs.enabled = false
file('biome.json', JSON.stringify(config))
cpSync('scripts/biome', join(dir, 'scripts/biome'), { recursive: true })

test('applies Node restrictions to browsers and detects Qwik projects', () => {
	const browserFiles = [
		'src/browser.ts',
		'app/browser.js',
		'welcome/browser.js',
		'public/worker.js',
	]
	const nodeFiles = ['scripts/hosted/worker.mjs', 'scripts/build.mjs', 'vite.config.ts']
	for (const path of [...browserFiles, ...nodeFiles])
		file(
			path,
			"import { readFile } from 'node:fs/promises'\nconst read = () => readFile('feed.json')\nexport { read }\n"
		)
	const imports = lint(...browserFiles, ...nodeFiles)
	const nodeImports = imports.filter(
		(entry) => entry.category === 'lint/correctness/noNodejsModules'
	)
	assert.deepEqual(new Set(nodeImports.map((entry) => entry.location.path)), new Set(browserFiles))
	const qwik = 'lint/correctness/useQwikValidLexicalScope'
	assert.ok(!imports.some((entry) => entry.category === qwik))
	file('package.json', JSON.stringify({ dependencies: { '@builder.io/qwik': '1.9.0' } }))
	assert.ok(lint('src/browser.ts').some((entry) => entry.category === qwik))
	rmSync(join(dir, 'package.json'))
})
const probe = 'src/bitwise.ts'
const category = 'lint/suspicious/noBitwiseOperators'

test('fails on informational diagnostics as well as errors', (t) => {
	t.after(() => {
		config.linter.rules.suspicious.noBitwiseOperators = 'error'
		file('biome.json', JSON.stringify(config))
	})
	file(probe, 'export const mask = (value: bigint) => value & 1n\n')
	const bitwise = lint(probe).find((d) => d.category === category)
	assert.equal(bitwise?.severity, 'error')
	config.linter.rules.suspicious.noBitwiseOperators = 'info'
	file('biome.json', JSON.stringify(config))
	const check = () =>
		spawnSync(execPath, [resolve('scripts/biome/check.mjs'), probe], {
			cwd: dir,
			encoding: 'utf8',
		})
	const native = spawnSync(
		execPath,
		[
			resolve('node_modules/@biomejs/biome/bin/biome'),
			'check',
			'--error-on-warnings',
			'--reporter=json',
			probe,
		],
		{ cwd: dir, encoding: 'utf8' }
	)
	assert.equal(native.status, 0, native.stderr)
	assert.deepEqual(
		JSON.parse(native.stdout).diagnostics.map((d) => d.severity),
		['info']
	)
	const info = check()
	assert.equal(info.status, 1)
	assert.ok((info.stdout + info.stderr).includes(category))
	assert.match(info.stderr, infoMessage)
	file(probe, 'export const isZero = (value: bigint) => value === 0n\n')
	const clean = check()
	assert.equal(clean.status, 0, clean.stderr)
})

function expectRuleLines(path, code, rule, severity, lines) {
	test(`${rule} in ${path}`, () => {
		file(path, code)
		const findings = lint(path).filter((entry) => entry.category === rule)
		assert.deepEqual(
			findings.map((entry) => entry.location.start.line).sort((a, b) => a - b),
			lines,
			path
		)
		for (const entry of findings) assert.equal(entry.severity, severity, path)
	})
}
const operators = ['&', '<<', '|', '^']
	.map((op, index) => `export const mask${index} = (value: bigint) => value ${op} 1n`)
	.join('\n')
expectRuleLines('src/reading/source-history.ts', operators, category, 'error', [4])
expectRuleLines(probe, operators, category, 'error', [1, 2, 3, 4])
const selectors = [
	':root:active-view-transition { opacity: 1; }',
	'li::marker { color: red; }',
	'details::details-content { opacity: 0; }',
].join('\n')
const baseline = 'lint/suspicious/useBaseline'
expectRuleLines('src/ui/motion.css', selectors, baseline, 'warning', [2, 3])
expectRuleLines('src/ui/install.css', selectors, baseline, 'warning', [1, 3])
expectRuleLines('src/ui/stats-motion.css', selectors, baseline, 'warning', [1, 2])
expectRuleLines('src/styles.css', selectors, baseline, 'warning', [1, 2, 3])
expectRuleLines('src/ui/stats.css', selectors, baseline, 'warning', [1, 2, 3])
expectRuleLines('src/other.css', selectors, baseline, 'warning', [1, 2, 3])

let errors
before(() => {
	pluginFiles(file)
	errors = lint('--only=plugin', hosted, 'src', 'test', 'scripts/biome-data-test')
})

test('produces error diagnostics without throwing', () => {
	for (const d of errors) {
		assert.equal(d.category, 'plugin', d.message)
		assert.equal(d.severity, 'error', d.message)
		assert.doesNotMatch(d.message, pluginError)
	}
})

test('requires shared hosted network helpers', () => {
	const flaggedFiles = errors.map((d) => d.location.path.split('/').pop())
	for (const [index, code] of invalid.entries())
		assert.ok(flaggedFiles.includes(`bad${index}.mjs`), code)
	for (const name of ['fake.mjs', 'unused.mjs']) assert.ok(flaggedFiles.includes(name), name)
	assert.ok(!flaggedFiles.includes('valid.mjs'))
	assert.ok(!errors.some((d) => d.message.includes('Delegate valid.yml')))
})

test('enforces input boundaries', () => {
	const issues = errors.filter((d) => d.location.path.endsWith('/unchecked.ts'))
	const flagged = new Set(issues.map((d) => d.location.start.line))
	for (const [i, source] of unchecked.entries())
		assert.ok(flagged.has(i + inputImports.length + 1), `Missing diagnostic for ${source}`)
	assert.ok(
		!errors.some((d) => d.location.path.endsWith('/checked.ts')),
		'Validated inputs should pass'
	)
})

test('resolves trusted modules from nested folders and rejects impostors', () => {
	assert.ok(!errors.some((d) => d.location.path.endsWith('/moved.ts')))
	for (const [fixture, count] of [
		['src/ui/settings/fake.ts', 4],
		['src/sources/nested/fake.ts', 2],
	]) {
		assert.equal(errors.filter((d) => d.location.path.endsWith(fixture)).length, count, fixture)
	}
})

test('requires translated interface copy', () => {
	const lines = errors
		.filter(
			(d) => d.location.path.endsWith('copy.ts') && d.message.startsWith('Move interface text')
		)
		.map((d) => d.location.start.line)
	assert.deepEqual(
		lines.sort((a, b) => a - b),
		badCopy.map((_, i) => i + 1)
	)
	assert.ok(!errors.some((d) => d.location.path.endsWith('allowed.test.ts')))
	assert.equal(errors.filter((d) => d.location.path.endsWith('view.tsx')).length, 4)
})

test('preserves metadata checks when a source moves', () => {
	for (const path of ['index.ts', 'science.ts', 'catalog/science.ts']) {
		const matches = errors.filter((d) => d.location.path.endsWith(`src/sources/${path}`))
		assert.equal(matches.length, 5, path)
	}
})

test('checks source registry, workflows, pins, templates, messages and reader constraints', () => {
	const messages = errors.map((d) => d.message)
	for (const expected of expectedFindings)
		assert.ok(
			messages.some((text) => text.includes(expected)),
			`Missing ${expected}\n${messages.join('\n')}`
		)
})

test('enforces accessibility', () => {
	file('index.html', '<html><body><button></button><img src="logo.png"></body></html>')
	const html = lint('--only=a11y', 'index.html').map((d) => d.category)
	for (const name of ['useAltText', 'useHtmlLang', 'useButtonType'])
		assert.ok(html.includes(`lint/a11y/${name}`), name)
})
test('enforces security, performance and correctness', () => {
	file(
		'src/checks.ts',
		`const fixed = 1
fixed = 2
eval(input)
async function load(urls) { for(const url of urls) await fetch(url) }`
	)
	const rules = lint(
		'--only=security',
		'--only=performance',
		'--only=correctness',
		'src/checks.ts'
	).map((d) => d.category)
	for (const rule of [
		'security/noGlobalEval',
		'performance/noAwaitInLoops',
		'correctness/noConstAssign',
	])
		assert.ok(rules.includes(`lint/${rule}`), rule)
})

test('keeps test code under the same maintainability checks as the reader', () => {
	const path = 'test/limits.test.ts'
	file(
		path,
		[
			"import * as fs from 'node:fs'",
			"import {expect} from 'vitest'",
			"const input = document.querySelector('input')!",
			'expect(process.argv).toBeDefined()',
			'function empty() {}',
			'function check(value: string) { if(true) return /test/.test(value) }',
			'async function work(items) {for (const item of items) await item()}',
			'function nested(value) {',
			'if (value) {\n'.repeat(7),
			'fs.statSync(input.value)\n'.repeat(298),
			'}'.repeat(8),
		].join('\n')
	)
	const found = new Set(lint(path).map((d) => d.category.split('/').pop()))
	for (const rule of [
		'noExcessiveLinesPerFile',
		'noExcessiveLinesPerFunction',
		'noExcessiveCognitiveComplexity',
		'noNonNullAssertion',
		'noProcessGlobal',
		'noEmptyBlockStatements',
		'noMisplacedAssertion',
		'noUnnecessaryConditions',
		'noNamespaceImport',
		'useTopLevelRegex',
		'noAwaitInLoops',
	])
		assert.ok(found.has(rule), rule)
})
