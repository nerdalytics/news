export const badCopy = [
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
export const inputImports = [
	"import {feedRows} from './schema.ts'",
	"import {safeUrl} from '../format.ts'",
]
export const unchecked = [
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

export const hosted = 'scripts/hosted/sources'
export const invalid = [
	...['fetch', 'globalThis.fetch', "globalThis['fetch']"].map((method) => `${method}(url)`),
	'const {fetch: send} = globalThis',
	'const {fetch} = globalThis',
	"import http from 'node:http'",
	"import 'https'",
	"require('node:https')",
	"import('node:http')",
]

export function pluginFiles(file) {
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
	const malformed = `const sources=[{id:'bad.id',mark:'X'},{id:'hn',tagline:m.taglines.github,fetch:'rss'},{id:'constructor',mark:'C'},{id:'${'x'.repeat(65)}',mark:'Y'}]`
	for (const path of ['index.ts', 'science.ts', 'catalog/science.ts'])
		file(`src/sources/${path}`, malformed)

	nestedInputs(file)
	hostedFiles(file)
	projectFiles(file)
}

function nestedInputs(file) {
	file(
		'src/ui/settings/moved.ts',
		`
  import {safeUrl} from '../../format.ts'
  import {sourceSearch} from '../../source-search.ts'
  import {parseCookies} from '../../cookies.ts'
  import {navigationQuery} from '../../route.ts'
  link.href = safeUrl(raw)
  sourceSearch(search.value)
  parseCookies(document.cookie)
  navigationQuery(location.search)`
	)
	file(
		'src/ui/settings/fake.ts',
		`
  import {safeUrl} from '../format.ts'
  import {sourceSearch} from '../source-search.ts'
  import {parseCookies} from '../cookies.ts'
  import {navigationQuery} from '../route.ts'
  link.href = safeUrl(raw)
  sourceSearch(search.value)
  parseCookies(document.cookie)
  navigationQuery(location.search)`
	)
	file(
		'src/sources/nested/moved.ts',
		`
  import {feedRows} from '../schema.ts'
  export function parse(input: unknown) { return feedRows(input, schema) }`
	)
	file(
		'src/sources/nested/fake.ts',
		`
  import {feedRows} from './schema.ts'
  export function parse(input: unknown) { return feedRows(input, schema) }`
	)
}

function hostedFiles(file) {
	const shared = "import {getJson as read} from '../lib.mjs'; export default () => read(url)"
	file(`${hosted}/valid.mjs`, shared)
	for (const [index, code] of invalid.entries())
		file(`${hosted}/bad${index}.mjs`, `${shared}\n${code}`)
	file(
		`${hosted}/fake.mjs`,
		"import {getJson} from './other.mjs'; export default () => getJson(url)"
	)
	file(`${hosted}/unused.mjs`, "import {getJson} from '../lib.mjs'; export default () => []")
}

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
		adapters: ['golem', 'removed'],
		producers: [
			['golem', 'rss'],
			['vanished', 'api'],
		],
		wrappers: ['golem', 'gone', 'gone'],
		sources: [
			{ id: 'constructor', mark: 'C', group: 'news', language: 'en', fetch: 'browser' },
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

function projectFiles(file) {
	file(
		'scripts/biome-data-test/project.js',
		Object.entries(data)
			.map(([k, v]) => `const ${k} = ${JSON.stringify(v)}`)
			.join('\n')
	)
}

export const expectedFindings = [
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
	'Duplicate source workflow',
	'Missing browser adapter for hn',
	'Match the fetch label for golem to rss',
	'Missing producer for hn',
	'Missing hosted workflow for hn',
	'Orphaned workflow for gone',
	'Orphaned producer for vanished',
	'Use m.taglines.hn in the assembled catalogue',
	'Duplicate badge',
	'Duplicate source ID',
	'Invalid source ID constructor',
	'Orphaned browser adapter for golem',
	'Orphaned browser adapter for removed',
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
]
