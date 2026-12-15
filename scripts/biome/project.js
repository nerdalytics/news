import { ast, defineRule, registerDiagnostic } from '@biomejs/runtime/plugin'

const slot = /\{\w+\}|\*/g
const braces = /[{}]/
const key = /^\{\{(?:description|about|requiresJS|\w+\.\w+)\}\}$/
const letters = /\p{L}/u
const brands = new Set(['TheNews', 'GitHub', 'iPhone, iPad & Mac', 'Android'])
const hour = /^\d+ (\*|\*\/\d+|\d+) \* \* \*$/

function registry({ sources, groups, languages, taglines }, report) {
	const ids = new Set()
	const marks = new Set()
	const unused = new Set(taglines)
	for (const source of sources) {
		const { id, group, language, mark, hosted, cron } = source
		if (ids.has(id)) report(`Duplicate source ID ${id}.`)
		if (marks.has(mark)) report(`Duplicate badge ${mark} at ${id}.`)
		if (!groups.includes(group)) report(`Unknown group for ${id}.`)
		if (!languages.includes(language)) report(`Unknown language for ${id}.`)
		if (!taglines.includes(id)) report(`Missing taglines.${id} in src/i18n/en.json.`)
		if (!hosted && source.fetch !== 'browser') report(`Use browser fetching for ${id}.`)
		ids.add(id)
		marks.add(mark)
		unused.delete(id)
		if (!hosted) continue
		const schedule = hour.exec(cron)?.[1]
		const hours = schedule === '*' ? 1 : schedule?.startsWith('*/') ? Number(schedule.slice(2)) : 24
		if (!schedule || hours !== (source.refreshHours ?? 1))
			report(`Match refreshHours for ${id} to .github/workflows/source-${id}.yml.`)
	}
	for (const id of ['hn', 'github']) if (!ids.has(id)) report(`Missing required source ${id}.`)
	for (const id of unused) report(`No source for taglines.${id} in src/i18n/en.json.`)
	for (const group of groups) {
		for (const language of ['de', 'fr', 'es']) {
			if (!sources.some((s) => s.group === group && s.language === language && !s.hosted))
				report(`Missing direct ${language} source for ${group}.`)
		}
	}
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

const checks = new Map([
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
