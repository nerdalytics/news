import { ast, defineRule, nodeKinds, registerDiagnostic } from '@biomejs/runtime/plugin'

const helpers = new Set(['fetchFeed', 'getText', 'getJson'])
const quotes = /^['"]|['"]$/g
const calls = nodeKinds('JS_CALL_EXPRESSION')
const transport = /^(?:node:)?(?:https?|http2|net|tls|undici)(?:\/|$)/

function sharedCall(callee, model) {
	if (callee.kind !== 'JS_IDENTIFIER_EXPRESSION') return false
	const spec = model.binding(callee.name)?.syntax().parent
	const clause = spec?.parent?.parent?.parent
	return (
		clause?.kind === 'JS_IMPORT_NAMED_CLAUSE' &&
		clause.source.text.replace(quotes, '') === '../lib.mjs' &&
		helpers.has(spec.name?.text ?? spec.text)
	)
}

export const sharedRequests = defineRule({
	query: ast('JS_MODULE', { semantic: true }),
	run(node, { model }) {
		for (const call of node.descendants(calls)) {
			if (sharedCall(call.callee, model)) return
		}
		registerDiagnostic(
			node,
			'error',
			'Call fetchFeed, getText or getJson imported from ../lib.mjs in each hosted adapter.'
		)
	},
})

export const noDirectTransport = defineRule({
	query: ast(
		'JS_IDENTIFIER_EXPRESSION',
		'JS_OBJECT_BINDING_PATTERN_PROPERTY',
		'JS_OBJECT_BINDING_PATTERN_SHORTHAND_PROPERTY',
		'JS_STATIC_MEMBER_EXPRESSION',
		'JS_COMPUTED_MEMBER_EXPRESSION',
		'JS_MODULE_SOURCE',
		'JS_IMPORT_CALL_EXPRESSION',
		'JS_CALL_EXPRESSION'
	),
	run(node) {
		if (
			node.kind === 'JS_IMPORT_CALL_EXPRESSION' ||
			node.kind === 'JS_MODULE_SOURCE' ||
			node.kind === 'JS_CALL_EXPRESSION'
		) {
			if (
				node.kind === 'JS_CALL_EXPRESSION' &&
				!['require', 'import', 'process.getBuiltinModule'].includes(node.callee.text)
			)
				return
			const source =
				node.kind === 'JS_MODULE_SOURCE' ? node : Array.from(node.arguments?.args ?? [])[0]
			if (transport.test(source?.text.replace(quotes, '')))
				registerDiagnostic(
					node,
					'error',
					'Use ../lib.mjs instead of importing a network transport.'
				)
			return
		}
		const name = (node.name ?? node.member ?? node).text.replace(quotes, '')
		if (name === 'fetch')
			registerDiagnostic(
				node,
				'error',
				'Use ../lib.mjs instead of direct fetch in hosted adapters.'
			)
	},
})
