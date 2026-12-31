import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const badCopy = [
	`node.innerHTML = '<svg><title>Menu</title></svg>'`,
	"el('button', 'primary', 'read')",
	"node.textContent = m.common.close ?? 'Close'",
	"node.innerText = busy ? m.feed.now : 'Idle'",
	"const hint = 'Find sources'; input.placeholder = hint",
	`node.setAttribute('aria-label', \`Show \${name}\`)`,
	"node.ariaDescription = 'Available choices'",
	"node.title = 'Open ' + item.title",
	"new Option('German', 'de')",
	"node.append('Today')",
	"node.alt = 'Preview'",
	"node.innerHTML = '<strong>Headline</strong>'",
	'node.innerHTML = \'<img alt="Preview">\'',
	"message('Welcome {name}', {name})",
	"const SWIPE_LABELS = {hide:'Hide'}",
	"function updatedLabel(){return 'Today'}",
	"const meta = {tagline: 'The latest news'}",
]
const goodCopy = [
	'node.append(icon(name))',
	"el('a', 'external link', item.title)",
	'input.placeholder = m.common.search',
	"node.setAttribute('aria-label', message(m.feed.settings, {name: source.name}))",
	"node.dataset.title = 'internal'",
	"node.setAttribute('data-id', 'hn')",
	"node.className = 'primary'",
	"node.append('→', source.name)",
	"new Option(m.common.automatic, 'auto')",
	"getText('https://example.org/stories', ctx, type)",
]
const inputImports = [
	"import {feedRows} from './schema.ts'",
	"import {safeUrl} from '../format.ts'",
]
const unchecked = [
	'function parsePrivate(raw: any) { return raw.list } async function load() { return parsePrivate(await getJson(url, ctx)) }',
	'const build = sessionStorage.getItem(key)',
	'document.cookie = input',
	'async function directXML() { return await getText(url, ctx) }',
	"new DOMParser().parseFromString(raw, 'text/html')",
	'async function shadowParser(parse) { return parse(await getJson(url, ctx)) }',
	'const query = search.value.trim()',
	'const chosen = select.value as Window',
	'new URLSearchParams(location.search)',
	'const path = window.location.pathname',
	"const cookie = document['cookie']",
	'function fakeCookie(parseCookies) { return parseCookies(document.cookie) }',
	'const storage = window.localStorage.getItem(key)',
	'export function parse(input: Response) { return input.items }',
	'export const parsePosts = (input: unknown) => input as Posts',
	'export function parseAgain(input: unknown) { const rows = feedRows(input, schema); return [rows, input] }',
	'export function parseMissing(input: unknown) { return [] }',
	'async function direct() { return await getJson<Story>(url, ctx) }',
	'async function cast() { const data = await getJson(url, ctx); return data as Story }',
	'const stored = storedJson(key); const copied = stored; const trusted = copied as Settings',
	'const untyped = JSON.parse(text)',
	'const raw = localStorage.getItem(key)',
	'const cookies = document.cookie',
	'fetch(endpoint)',
	'response.json()',
	'node.innerHTML = title',
	"node['outerHTML'] = body",
	'node.insertAdjacentHTML(position, input)',
	'link.href = raw',
	"link.setAttribute('href', raw)",
	'window.open(raw)',
	'location.assign(raw)',
	'function shadow(safeUrl) { link.href = safeUrl(raw) }',
	'function overwrite() { let url = safeUrl(raw); url = raw; link.href = url }',
	'export function parseShadow(input: unknown) { function feedValue() {} return feedValue(input, schema) }',
	'export function parseFake(input: unknown) { function feedRows() {} return feedRows(input, schema) }',
]
const checked = [
	"import {getText} from '../net.ts'",
	"function parseAtom(xml:string) { return new DOMParser().parseFromString(xml,'application/xml') }",
	'async function atom() { return parseAtom(await getText(endpoint, ctx, mime)) }',
	"import {feedValue} from './schema.ts'",
	'export const parseSnapshot = (input:unknown) => feedValue(input, snapshot)',
	"export function parseXML(xml:string) { return new DOMParser().parseFromString(xml,'application/xml') }",
	"import {parseCookies} from '../cookies.ts'",
	"import {navigationQuery} from '../route.ts'",
	"import {searchText} from '../validation.ts'",
	'const query = searchText(search.value)',
	'const params = new URLSearchParams(navigationQuery(location.search))',
	"import {feedRows as decode} from './schema.ts'",
	"import {safeUrl as checkUrl} from '../format.ts'",
	"import {getJson} from '../net.ts'",
	"export const parse = (input:unknown) => decode(input,schema,'items')",
	'async function fetchFeed() { return parse(await getJson(endpoint, ctx)) }',
	'const url = checkUrl(raw); const copy = url; if (copy) link.href = copy',
	'const values = parseCookies(document.cookie)',
	'const parsed = storedJson(key); if (isRecord(parsed)) show(parsed)',
	'node.textContent = text',
]
const dir = mkdtempSync(join(tmpdir(), 'thenews-lint-'))
function file(path, data) {
	const target = join(dir, path)
	mkdirSync(dirname(target), { recursive: true })
	writeFileSync(target, data)
}
function lint(...args) {
	const run = spawnSync(
		process.execPath,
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
	assert.equal(run.status, 1, run.stderr)
	const { diagnostics } = JSON.parse(run.stdout)
	return diagnostics
}
function expectRuleLines(path, code, category, severity, lines) {
	file(path, code)
	const findings = lint(path).filter((entry) => entry.category === category)
	assert.deepEqual(
		findings.map((entry) => entry.location.start.line).sort((a, b) => a - b),
		lines,
		path
	)
	for (const entry of findings) assert.equal(entry.severity, severity, path)
}
try {
	const config = JSON.parse(readFileSync('biome.json', 'utf8'))
	config.vcs.enabled = false
	file('biome.json', JSON.stringify(config))
	cpSync('scripts/biome', join(dir, 'scripts/biome'), { recursive: true })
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
	const probe = 'src/bitwise.ts'
	file(probe, 'export const mask = (value: bigint) => value & 1n\n')
	const category = 'lint/suspicious/noBitwiseOperators'
	const bitwise = lint(probe).find((d) => d.category === category)
	assert.equal(bitwise?.severity, 'error')
	config.linter.rules.suspicious.noBitwiseOperators = 'info'
	file('biome.json', JSON.stringify(config))
	const check = () =>
		spawnSync(process.execPath, [resolve('scripts/biome/check.mjs'), probe], {
			cwd: dir,
			encoding: 'utf8',
		})
	const native = spawnSync(
		process.execPath,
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
	assert.match(info.stderr, /informational diagnostics/)
	file(probe, 'export const isZero = (value: bigint) => value === 0n\n')
	const clean = check()
	assert.equal(clean.status, 0, clean.stderr)
	config.linter.rules.suspicious.noBitwiseOperators = 'error'
	file('biome.json', JSON.stringify(config))
	const operators = ['&', '<<', '|', '^']
		.map((op, index) => `export const mask${index} = (value: bigint) => value ${op} 1n`)
		.join('\n')
	expectRuleLines('src/reading.ts', operators, category, 'error', [4])
	expectRuleLines(probe, operators, category, 'error', [1, 2, 3, 4])
	const selectors = [
		':root:active-view-transition { opacity: 1; }',
		'li::marker { color: red; }',
		'details::details-content { opacity: 0; }',
	].join('\n')
	const baseline = 'lint/suspicious/useBaseline'
	expectRuleLines('src/styles.css', selectors, baseline, 'warning', [3])
	expectRuleLines('src/ui/stats.css', selectors, baseline, 'warning', [1, 2])
	expectRuleLines('src/other.css', selectors, baseline, 'warning', [1, 2, 3])
	file('src/sources/checked.ts', checked.join('\n'))
	file('src/sources/unchecked.ts', [...inputImports, ...unchecked].join('\n'))
	file('src/ui/copy.ts', [...badCopy, ...goodCopy].join('\n'))
	file(
		'src/ui/view.tsx',
		`const view = <button aria-label="Close" title={'Help'}>Save {'Story'}</button>
const translated = <span className="badge" title={m.common.search}>{source.name}</span>`
	)
	file('test/allowed.test.ts', badCopy.join('\n'))
	file(
		'src/ui/thermo.ts',
		"part('rect', {class:'thermo-fill',height:2,y:1,fill:'red'})\npart('circle',{class:'thermo-bulb',fill:'red'})"
	)
	file('src/temperature.ts', "const WINDOWS = ['day']; const HEAT = {block:-2,hide:-1}")
	file(
		'src/ui/gestures.ts',
		'const SWIPE_MAX_PX=5, SWIPE_LONG_PX=5, PULL_MAX_PX=4, PULL_COMMIT_PX=8'
	)
	file(
		'src/sources/index.ts',
		"const sources=[{id:'bad.id',mark:'X'},{id:'hn',tagline:m.taglines.github,fetch:'rss'}]"
	)
	const hosted = 'scripts/hosted/sources'
	const shared = "import {getJson as read} from '../lib.mjs'; export default () => read(url)"
	file(`${hosted}/valid.mjs`, shared)
	const invalid = [
		'fetch(url)',
		'globalThis.fetch(url)',
		'const {fetch: send} = globalThis',
		'const {fetch} = globalThis',
		"globalThis['fetch'](url)",
		"import http from 'node:http'",
		"import 'https'",
		"require('node:https')",
		"import('node:http')",
	]
	for (const [index, code] of invalid.entries())
		file(`${hosted}/bad${index}.mjs`, `${shared}\n${code}`)
	file(
		`${hosted}/fake.mjs`,
		"import {getJson} from './other.mjs'; export default () => getJson(url)"
	)
	file(`${hosted}/unused.mjs`, "import {getJson} from '../lib.mjs'; export default () => []")
	const job = { id: 'hn', source: 'hn', count: 1, uses: './.github/workflows/hosted-source.yml' }
	const data = {
		sourceJobs: [
			{ ...job, file: 'valid.yml' },
			{ ...job, file: 'wrong.yml', source: 'other' },
			{ ...job, file: 'extra.yml', count: 2 },
			{ ...job, file: 'inline.yml', uses: null },
		],
		dependencyPins: {
			node: '22',
			npm: 'npm@latest',
			direct: [['example', '^1.0.0', '1.0.1']],
			locked: [['node_modules/example', '1.0.1', null]],
			workflows: [{ file: 'sample.yml', uses: 'actions/setup-node@v7', version: '22' }],
		},
		registry: {
			sources: [
				{ id: 'hn', mark: 'H', group: 'news', language: 'en', hosted: true, cron: '0 */12 * * *' },
				{ id: 'hn', mark: 'H', group: 'news', language: 'en', fetch: 'browser' },
				{ id: 'golem', mark: 'GO', group: 'news', language: 'de', hosted: true, cron: '0 * * * *' },
			],
			groups: ['news'],
			languages: ['en', 'de'],
			taglines: ['old'],
		},
		messages: {
			en: { status: 'Read {n}', save: 'Save' },
			fr: { status: 'Lus {count}', other: '', more: 'Oops {' },
		},
		templates: { 'welcome/index.html': ['TheNews', '{{common.search}}', 'Search sources'] },
	}
	file(
		'scripts/biome-data-test/project.js',
		Object.entries(data)
			.map(([k, v]) => `const ${k} = ${JSON.stringify(v)}`)
			.join('\n')
	)
	const errors = lint('--only=plugin', hosted, 'src', 'test', 'scripts/biome-data-test')
	for (const d of errors) {
		assert.equal(d.category, 'plugin', d.message)
		assert.equal(d.severity, 'error', d.message)
		assert.doesNotMatch(d.message, /errored/)
	}
	const flaggedFiles = errors.map((d) => d.location.path.split('/').pop())
	for (const [index, code] of invalid.entries())
		assert.ok(flaggedFiles.includes(`bad${index}.mjs`), code)
	for (const name of ['fake.mjs', 'unused.mjs']) assert.ok(flaggedFiles.includes(name), name)
	assert.ok(!flaggedFiles.includes('valid.mjs'))
	assert.ok(!errors.some((d) => d.message.includes('Delegate valid.yml')))
	const issues = errors.filter((d) => d.location.path.endsWith('/unchecked.ts'))
	const flagged = new Set(issues.map((d) => d.location.start.line))
	for (const [i, source] of unchecked.entries())
		assert.ok(flagged.has(i + inputImports.length + 1), `Missing diagnostic for ${source}`)
	assert.ok(
		!errors.some((d) => d.location.path.endsWith('/checked.ts')),
		'Validated inputs should pass'
	)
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
	const messages = errors.map((d) => d.message)
	for (const expected of [
		'Delegate wrong.yml',
		'Delegate extra.yml',
		'Delegate inline.yml',
		'thermo-fill height',
		'thermo-fill y',
		'thermo-fill fill',
		'thermo-bulb fill',
		'seven heat windows',
		'cool its source',
		'SWIPE_MAX_PX',
		'PULL_MAX_PX',
		'alphanumeric source ID',
		'm.taglines.hn',
		'fetch label',
		'Pin Node in .node-version',
		'Pin npm in packageManager',
		'Pin the exact locked version of example',
		'Check version and integrity for node_modules/example',
		'Pin the full action commit in sample.yml',
		'Use .node-version in sample.yml',
		'Duplicate badge',
		'Duplicate source ID',
		'Missing required source',
		'Missing direct de source for news',
		'Missing direct fr source for news',
		'refreshHours',
		'Missing taglines.hn',
		'No source for taglines.old',
		'Match status',
		'Match save',
		'Invalid text for other',
		'Invalid text for more',
		'inline copy',
	])
		assert.ok(
			messages.some((text) => text.includes(expected)),
			`Missing ${expected}\n${messages.join('\n')}`
		)
	file('index.html', '<html><body><button></button><img src="logo.png"></body></html>')
	const html = lint('--only=a11y', 'index.html').map((d) => d.category)
	for (const name of ['useAltText', 'useHtmlLang', 'useButtonType'])
		assert.ok(html.includes(`lint/a11y/${name}`), name)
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
	process.stdout.write(
		`Verified ${badCopy.length} inline copy examples, ${unchecked.length} unsafe input examples, JSX, project rules, file-specific overrides, diagnostic severity, accessibility, security, correctness and performance.\n`
	)
} finally {
	rmSync(dir, { recursive: true, force: true })
}
