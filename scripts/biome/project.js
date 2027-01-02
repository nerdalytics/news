import { ast, defineRule, registerDiagnostic } from '@biomejs/runtime/plugin'
import { validSourceId } from './source-id.js'

const slot = /\{\w+\}|\*/g
const braces = /[{}]/
const key = /^\{\{(?:description|about|requiresJS|\w+\.\w+)\}\}$/
const letters = /\p{L}/u
const brands = new Set(['TheNews', 'GitHub', 'iPhone, iPad & Mac', 'Android'])
const hour = /^\d+ (\*|\*\/\d+|\d+) \* \* \*$/

function metadata(source, catalogue, report) {
	const { id, group, language } = source
	if (!validSourceId(id)) report(`Invalid source ID ${id}.`)
	if (!catalogue.groups.includes(group)) report(`Unknown group for ${id}.`)
	if (!catalogue.languages.includes(language)) report(`Unknown language for ${id}.`)
	if (!catalogue.taglines.includes(id)) report(`Missing taglines.${id} in src/i18n/en.json.`)
	if (!source.matchesTagline) report(`Use m.taglines.${id} in the assembled catalogue.`)
	if (!source.hosted && !source.adapter) report(`Missing browser adapter for ${id}.`)
	if (!source.hosted && source.fetch !== 'browser') report(`Use browser fetching for ${id}.`)
}

function cadence({ cron, refreshHours, id }, report) {
	const schedule = hour.exec(cron)?.[1]
	const hours = schedule === '*' ? 1 : schedule?.startsWith('*/') ? Number(schedule.slice(2)) : 24
	if (!schedule || hours !== (refreshHours ?? 1))
		report(`Match refreshHours for ${id} to .github/workflows/source-${id}.yml.`)
}

function hostedFiles({ sources, producers, wrappers }, report) {
	const methods = new Map(producers)
	const jobs = new Set(wrappers)
	if (jobs.size !== wrappers.length)
		report('Duplicate source workflow. Use one wrapper per hosted ID.')
	for (const source of sources) {
		if (!source.hosted) continue
		const { id, fetch } = source
		if (!jobs.delete(id)) report(`Missing hosted workflow for ${id}.`)
		if (!methods.has(id)) report(`Missing producer for ${id}.`)
		else if (fetch !== methods.get(id))
			report(`Match the fetch label for ${id} to ${methods.get(id)}.`)
		methods.delete(id)
		cadence(source, report)
	}
	for (const id of jobs) report(`Orphaned workflow for ${id}.`)
	for (const id of methods.keys()) report(`Orphaned producer for ${id}.`)
}

function languagesByGroup({ sources, groups }, report) {
	for (const group of groups) {
		for (const language of ['de', 'fr', 'es']) {
			if (!sources.some((s) => s.group === group && s.language === language && !s.hosted))
				report(`Missing direct ${language} source for ${group}.`)
		}
	}
}

function registry(catalogue, report) {
	const ids = new Set()
	const marks = new Set()
	const unused = new Set(catalogue.taglines)
	const adapters = new Set(catalogue.adapters)
	for (const source of catalogue.sources) {
		const { id, mark } = source
		if (ids.has(id)) report(`Duplicate source ID ${id}.`)
		if (marks.has(mark)) report(`Duplicate badge ${mark} at ${id}.`)
		metadata(source, catalogue, report)
		ids.add(id)
		marks.add(mark)
		unused.delete(id)
		if (!source.hosted) adapters.delete(id)
	}
	for (const id of ['hn', 'github']) if (!ids.has(id)) report(`Missing required source ${id}.`)
	for (const id of unused) report(`No source for taglines.${id} in src/i18n/en.json.`)
	for (const id of adapters) report(`Orphaned browser adapter for ${id}.`)
	hostedFiles(catalogue, report)
	languagesByGroup(catalogue, report)
}

function signature(tree, path, report, result = new Map()) {
	for (const [name, value] of Object.entries(tree)) {
		const field = path ? `${path}.${name}` : name
		if (value && typeof value === 'object' && !Array.isArray(value)) {
			signature(value, field, report, result)
			continue
		}
		if (typeof value !== 'string' || !value.trim() || braces.test(value.replace(slot, ''))) {
			report(`Invalid text for ${field}.`)
			continue
		}
		const tokens = value.match(slot) ?? []
		if (tokens.filter((t) => t === '*').length % 2) report(`Unmatched emphasis in ${field}.`)
		result.set(field, tokens.sort((a, b) => a.localeCompare(b)).join(' '))
	}
	return result
}

function messages(catalogues, report) {
	const english = signature(catalogues.en, '', (msg) => report(`src/i18n/en.json ${msg}`))
	for (const [lang, text] of Object.entries(catalogues)) {
		if (lang === 'en') continue
		const file = `src/i18n/${lang}.json`
		const actual = signature(text, '', (msg) => report(`${file} ${msg}`))
		for (const field of new Set([...english.keys(), ...actual.keys()])) {
			if (english.get(field) !== actual.get(field))
				report(`Match ${field} in ${file} to the English key, placeholders and emphasis.`)
		}
	}
}

function templates(pages, report) {
	for (const [page, texts] of Object.entries(pages)) {
		for (const text of texts) {
			if (letters.test(text) && !brands.has(text) && !key.test(text))
				report(
					`${page} contains inline copy "${text}". Use a translation key like {{common.sources}}.`
				)
		}
	}
}

const exact = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/
const integrity = /^sha512-[A-Za-z0-9+/]{86}==$/
const commit = /@[a-f0-9]{40}$/

function dependencyPins({ node, npm, direct, locked, workflows }, report) {
	if (!exact.test(node)) report('Pin Node in .node-version.')
	if (!npm?.startsWith('npm@') || !exact.test(npm.slice(4))) report('Pin npm in packageManager.')
	for (const [name, version, resolved] of direct) {
		if (!exact.test(version) || version !== resolved)
			report(`Pin the exact locked version of ${name}`)
	}
	for (const [name, version, hash] of locked) {
		if (!exact.test(version) || !integrity.test(hash))
			report(`Check version and integrity for ${name}`)
	}
	pinnedWorkflows(workflows, report)
}

function pinnedWorkflows(workflows, report) {
	for (const { file, uses, node: nodeFile, version } of workflows) {
		if (!commit.test(uses)) report(`Pin the full action commit in ${file} for ${uses}`)
		if (
			uses.startsWith('actions/setup-node@') &&
			(nodeFile !== '.node-version' || version !== undefined)
		)
			report(`Use .node-version in ${file}`)
	}
}

function sourceJobs(entries, report) {
	for (const { file, id, count, uses, source } of entries) {
		if (count !== 1 || uses !== './.github/workflows/hosted-source.yml' || source !== id)
			report(`Delegate ${file} to hosted-source.yml with source ${id} as its only job.`)
	}
}

const checks = new Map([
	['sourceJobs', sourceJobs],
	['dependencyPins', dependencyPins],
	['registry', registry],
	['messages', messages],
	['templates', templates],
])
export const project = defineRule({
	query: ast('JS_VARIABLE_DECLARATOR'),
	run(node) {
		const check = checks.get(node.id.text)
		if (check)
			check(JSON.parse(node.initializer.expression.text), (message) =>
				registerDiagnostic(node.id, 'error', message)
			)
	},
})
