import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
// biome-ignore lint/correctness/noUnresolvedImports: jsdom exposes lib/api.js via the package main field.
import { JSDOM } from 'jsdom'
import { runnerImport } from 'vite'
import { parse } from 'yaml'

const sourceFile = /^source-(.+)\.ya?ml$/
const sourceJobs = []
const schedules = new Map()
for (const file of readdirSync('.github/workflows')) {
	const id = sourceFile.exec(file)?.[1]
	if (!id) continue
	const workflow = parse(readFileSync(`.github/workflows/${file}`, 'utf8'))
	schedules.set(id, workflow.on?.schedule?.[0]?.cron)
	const jobs = Object.values(workflow.jobs ?? {})
	sourceJobs.push({
		file,
		id,
		count: jobs.length,
		uses: jobs[0]?.uses,
		source: jobs[0]?.with?.source,
	})
}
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
	cron: schedules.get(id),
}))
const workflowFile = /\.ya?ml$/

function dependencyPins() {
	const manifest = JSON.parse(readFileSync('package.json', 'utf8'))
	const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8'))
	const workflows = []
	for (const file of readdirSync('.github/workflows')) {
		if (!workflowFile.test(file)) continue
		const workflow = parse(readFileSync(`.github/workflows/${file}`, 'utf8'))
		for (const job of Object.values(workflow.jobs)) {
			for (const { uses, with: options } of [job, ...(job.steps ?? [])]) {
				if (!uses || uses.startsWith('./')) continue
				workflows.push({
					file,
					uses,
					node: options?.['node-version-file'],
					version: options?.['node-version'],
				})
			}
		}
	}
	return {
		node: readFileSync('.node-version', 'utf8').trim(),
		npm: manifest.packageManager,
		direct: ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'].flatMap(
			(key) =>
				Object.entries(manifest[key] ?? {}).map(([name, version]) => [
					name,
					version,
					packages[`node_modules/${name}`]?.version,
				])
		),
		locked: Object.entries(packages)
			.filter(([name]) => name)
			.map(([name, { version, integrity }]) => [name, version, integrity]),
		workflows,
	}
}

const data = {
	sourceJobs,
	dependencyPins: dependencyPins(),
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
