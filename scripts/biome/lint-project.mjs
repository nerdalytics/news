import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
// biome-ignore lint/correctness/noUnresolvedImports: jsdom exposes lib/api.js via the package main field.
import { JSDOM } from 'jsdom'
import { runnerImport } from 'vite'

const cron = /^\s*-\s*cron:\s*["']([^"']+)["']/m
const attributes = new Set([
	'aria-label',
	'aria-description',
	'aria-placeholder',
	'aria-roledescription',
	'aria-valuetext',
	'alt',
	'placeholder',
	'title',
	'label',
])
function template(path) {
	const { window } = new JSDOM(readFileSync(path, 'utf8'))
	const { document } = window
	for (const element of document.querySelectorAll('script,style')) element.remove()
	const copy = []
	const walker = document.createTreeWalker(document, window.NodeFilter.SHOW_TEXT)
	while (walker.nextNode()) {
		const value = walker.currentNode.textContent.trim()
		if (value) copy.push(value)
	}
	for (const element of document.querySelectorAll('*')) {
		for (const attr of element.attributes) if (attributes.has(attr.name)) copy.push(attr.value)
		if (element.matches('meta[name=description]')) copy.push(element.content)
		if (element.matches('input[type=button],input[type=submit],input[type=reset]'))
			copy.push(element.value)
	}
	window.close()
	return [path, copy]
}

const [
	{
		module: { SOURCES },
	},
	{
		module: { GROUPS, LANGUAGES },
	},
	{
		module: { languageNames },
	},
] = await Promise.all(
	['sources/index', 'sources/types', 'i18n/index'].map((name) =>
		runnerImport(`./src/${name}.ts`, { configFile: false })
	)
)
const messages = Object.fromEntries(
	Object.keys(languageNames).map((lang) => [
		lang,
		JSON.parse(readFileSync(`src/i18n/${lang}.json`, 'utf8')),
	])
)
const sources = SOURCES.map(({ id, mark, group, language, hosted, refreshHours, fetch }) => ({
	id,
	mark,
	group,
	language,
	hosted,
	refreshHours,
	fetch,
	cron: hosted
		? cron.exec(readFileSync(`.github/workflows/source-${id}.yml`, 'utf8'))?.[1]
		: undefined,
}))
const data = {
	registry: {
		sources,
		groups: GROUPS.map((group) => group.id),
		languages: Object.keys(LANGUAGES),
		taglines: Object.keys(messages.en.taglines),
	},
	messages,
	templates: Object.fromEntries(
		['index.html', 'welcome/index.html', 'app/index.html'].map(template)
	),
}
const dir = mkdtempSync('scripts/biome-data-')
try {
	const path = join(dir, 'project.js')
	writeFileSync(
		path,
		Object.entries(data)
			.map(([name, value]) => `const ${name} = ${JSON.stringify(value, null, 2)}\n`)
			.join('')
	)
	execFileSync(
		process.execPath,
		['node_modules/@biomejs/biome/bin/biome', 'lint', '--only=plugin', path],
		{ stdio: 'inherit' }
	)
} finally {
	rmSync(dir, { recursive: true, force: true })
}
