import { argumentOf, binding, imported, quotes, report, xmlTypes } from './input-bindings.js'

export const parserName = /^parse(?:[A-Z]|$)/

function isDecoded(value, xml, parent, source) {
	const args = Array.from(parent?.arguments?.args ?? [])
	if (xml)
		return (
			parent?.callee?.text === 'new DOMParser().parseFromString' &&
			xmlTypes.has(args[1]?.text.replace(quotes, ''))
		)
	return (
		source?.from === 'sources/schema.ts' &&
		(source.name === 'feedRows' || source.name === 'feedValue') &&
		args[0]?.text === value.text &&
		args.length >= 2
	)
}

export function checkParser(fn, model, path) {
	const params = Array.from(fn.parameters?.items ?? [])
	const input = params.find((p) => p.typeAnnotation?.ty?.kind === 'TS_UNKNOWN_TYPE') ?? params[0]
	const kind = input?.typeAnnotation?.ty?.kind
	const xml = kind === 'TS_STRING_TYPE'
	if (input?.binding?.kind !== 'JS_IDENTIFIER_BINDING' || (!xml && kind !== 'TS_UNKNOWN_TYPE')) {
		report(fn, 'Accept untrusted feed JSON as unknown and decode it before using its fields.')
		return
	}
	let decoded = false
	for (const reference of model.asBinding(input.binding)?.allReferences() ?? []) {
		const value = reference.syntax().parent
		const parent = argumentOf(value)
		const callee = parent?.callee

		const source = imported(callee, model, path)
		if (isDecoded(value, xml, parent, source)) {
			decoded = true
			continue
		}
		if (
			callee?.text === 'Object.hasOwn' ||
			(source?.name === 'isRecord' && source.from === 'validation.ts')
		)
			continue
		report(
			value,
			'Use only decoded feed data here. Pass the original input directly to feedRows or feedValue.'
		)
	}
	if (!decoded)
		report(input, 'Validate the feed parameter with feedRows, feedValue or the XML parser.')
}

export function feedConsumer(node, model, path) {
	if (node.parent?.kind !== 'JS_AWAIT_EXPRESSION' || !path.includes('/src/sources/')) return false
	const callee = argumentOf(node.parent)?.callee
	const source = imported(callee, model, path)
	if (source) {
		if (source.from === 'sources/schema.ts')
			return source.name === 'feedRows' && imported(node.callee, model, path)?.name === 'getJson'
		return source.from.startsWith('sources/') && parserName.test(source.name)
	}
	if (!parserName.test(callee?.text ?? '')) return false
	const parser = binding(callee, model)
	if (parser?.isExported()) return true
	const declaration = parser?.syntax().parent
	if (declaration?.kind !== 'JS_FUNCTION_DECLARATION') return false
	checkParser(declaration, model, path)
	return true
}
