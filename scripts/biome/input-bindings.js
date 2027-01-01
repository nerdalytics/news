import { registerDiagnostic } from '@biomejs/runtime/plugin'

export const quotes = /^['"]|['"]$/g
export const xmlTypes = new Set(['application/xml', 'text/xml'])

export function report(node, message) {
	registerDiagnostic(node, 'error', message)
}

export function argumentOf(value) {
	const list = value?.parent
	return list?.kind === 'JS_CALL_ARGUMENT_LIST' ? list.parent?.parent : undefined
}

export function binding(node, model) {
	return node?.kind === 'JS_IDENTIFIER_EXPRESSION' ? model.binding(node.name) : undefined
}

function relativeModule(path, specifier) {
	if (!specifier.startsWith('./') && !specifier.startsWith('../')) return ''
	const segments = path.split('/src/').pop().split('/')
	segments.pop()
	for (const part of specifier.split('/')) {
		if (part === '.') continue
		if (part === '..') {
			if (!segments.length) return ''
			segments.pop()
		} else segments.push(part)
	}
	return segments.join('/')
}

export function imported(node, model, path) {
	const spec = binding(node, model)?.syntax().parent
	const clause = spec?.parent?.parent?.parent
	if (clause?.kind !== 'JS_IMPORT_NAMED_CLAUSE') return undefined
	const from = relativeModule(path, clause.source.text.replace(quotes, ''))
	return { name: spec.name?.text ?? spec.text, from }
}
