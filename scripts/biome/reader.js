import { ast, defineRule, nodeKinds, registerDiagnostic } from '@biomejs/runtime/plugin'
import { validSourceId } from './source-id.js'

const declarations = nodeKinds('JS_VARIABLE_DECLARATOR')

function fields(node) {
	const entries = new Map()
	for (const member of node.members ?? []) {
		if (member.kind === 'JS_PROPERTY_OBJECT_MEMBER')
			entries.set(member.name.text.replaceAll(/['"]/g, ''), member.value)
	}
	return entries
}

function literal(node) {
	return node?.text.replace(/^['"]|['"]$/g, '')
}

function checkFetchLabel(node, source, id) {
	const declaration = node.parent?.parent?.parent?.parent
	if (
		!source.has('fetch') &&
		!source.has('hosted') &&
		declaration?.variableAnnotation?.ty?.text === 'readonly Publication[]'
	)
		return
	const fetch = literal(source.get('fetch'))
	const hosted = source.get('hosted')?.text === 'true'
	if (hosted ? !['api', 'rss'].includes(fetch) : fetch !== 'browser')
		registerDiagnostic(
			source.get('fetch') ?? node,
			'error',
			`Set the fetch label for ${id} to ${hosted ? 'api or rss' : 'browser'}.`
		)
}

export const sourceMetadata = defineRule({
	query: ast('JS_OBJECT_EXPRESSION'),
	run(node, { filePath }) {
		if (!filePath.replaceAll('\\', '/').includes('/src/sources/')) return
		const source = fields(node)
		if (!source.has('tagline') && !source.has('mark')) return
		const id = literal(source.get('id'))
		if (!validSourceId(id)) {
			registerDiagnostic(
				source.get('id') ?? node,
				'error',
				'Use a lowercase alphanumeric source ID that survives the cookie format.'
			)
			return
		}
		if (source.get('tagline')?.text !== `m.taglines.${id}`)
			registerDiagnostic(
				source.get('tagline') ?? node,
				'error',
				`Use m.taglines.${id} for this source.`
			)

		checkFetchLabel(node, source, id)
	},
})

export const gaugeStyles = defineRule({
	query: ast('JS_OBJECT_EXPRESSION'),
	run(node, { filePath }) {
		if (!filePath.endsWith('thermo.ts')) return
		const attrs = fields(node)
		const name = literal(attrs.get('class'))
		if (name !== 'thermo-fill' && name !== 'thermo-bulb') return
		for (const key of name === 'thermo-fill' ? ['y', 'height', 'fill'] : ['fill']) {
			if (attrs.has(key))
				registerDiagnostic(attrs.get(key), 'error', `Leave ${name} ${key} to the stylesheet.`)
		}
	},
})

function gestureLimits(node, values) {
	for (const [max, threshold] of [
		['SWIPE_MAX_PX', 'SWIPE_LONG_PX'],
		['PULL_MAX_PX', 'PULL_COMMIT_PX'],
	]) {
		const limit = values.get(max)
		if (!(Number(limit?.text) > Number(values.get(threshold)?.text)))
			registerDiagnostic(limit ?? node, 'error', `Keep ${max} above ${threshold}.`)
	}
}

function temperatureLimits(node, values) {
	const windows = values.get('WINDOWS')
	if (Array.from(windows?.elements ?? []).length !== 7)
		registerDiagnostic(
			windows ?? node,
			'error',
			'Keep seven heat windows in the stored temperature format.'
		)
	const heat = fields(values.get('HEAT') ?? {})
	if (!(Number(heat.get('hide')?.text) < Number(heat.get('block')?.text)))
		registerDiagnostic(
			heat.get('hide') ?? node,
			'error',
			'Hiding an entry must cool its source more than blocking it.'
		)
}

export const readerLimits = defineRule({
	query: ast('JS_MODULE'),
	run(node, { filePath }) {
		if (!filePath.endsWith('gestures.ts') && !filePath.endsWith('temperature.ts')) return
		const values = new Map()
		for (const child of node.descendants(declarations)) {
			const expr = child.initializer?.expression
			if (expr) values.set(child.id.text, expr.kind === 'TS_AS_EXPRESSION' ? expr.expression : expr)
		}

		if (filePath.endsWith('gestures.ts')) gestureLimits(node, values)
		else temperatureLimits(node, values)
	},
})
