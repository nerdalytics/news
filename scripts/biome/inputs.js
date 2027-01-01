import { ast, defineRule } from '@biomejs/runtime/plugin'
import { checkParser, feedConsumer, parserName } from './feed-parsers.js'
import { argumentOf, binding, imported, quotes, report, xmlTypes } from './input-bindings.js'

const wrappers = new Set([
	'JS_PARENTHESIZED_EXPRESSION',
	'JS_AWAIT_EXPRESSION',
	'TS_NON_NULL_ASSERTION_EXPRESSION',
])
const unsafeHtml = new Set(['innerHTML', 'outerHTML', 'srcdoc'])
const rawJson = new Set(['getJson', 'parseJson', 'storedJson'])

function member(node) {
	return node?.member?.text.replace(quotes, '')
}

export const publicFeedParsers = defineRule({
	query: ast('JS_MODULE', { semantic: true }),
	run(_node, { filePath, model }) {
		const path = filePath.replaceAll('\\', '/')
		if (!path.includes('/src/sources/')) return
		for (const exported of model.allExportedBindings()) {
			const id = exported.syntax()
			if (!parserName.test(id.text)) continue
			const declaration = id.parent
			const fn = declaration.initializer?.expression ?? declaration
			checkParser(fn, model, path)
		}
	},
})

function origin(expression, model) {
	const visited = new Set()
	let value = expression
	while (value) {
		if (wrappers.has(value.kind)) {
			value = value.expression ?? value.argument
			continue
		}
		const variable = binding(value, model)
		const declaration = variable?.syntax().parent
		if (declaration?.kind !== 'JS_VARIABLE_DECLARATOR' || !declaration.initializer) break
		if (visited.has(value.text) || variable.allWrites().length) break
		visited.add(value.text)
		value = declaration.initializer.expression
	}
	return value
}

function checkedUrl(expr, model, path) {
	const value = origin(expr, model)
	if (!value) return false
	if (value.kind === 'JS_TEMPLATE_EXPRESSION') {
		const parts = Array.from(value.elements)
		if (parts[0]?.text === '#') return true
		return (
			path.endsWith('/src/ui/open.ts') &&
			parts.length === 2 &&
			parts[0]?.text === 'x-safari-' &&
			checkedUrl(parts[1].expression, model, path)
		)
	}
	if (value.kind !== 'JS_CALL_EXPRESSION') return false
	const fn = imported(value.callee, model, path)
	if (fn?.name === 'safeUrl' && fn.from === 'format.ts') return true
	if (fn?.name === 'currentPage' && fn.from === 'project.ts') return true
	if (fn?.name === 'destination' && fn.from === 'route.ts') return true
	return (
		(value.callee.text === 'URL.createObjectURL' && path.endsWith('/src/ui/backup-dialog.ts')) ||
		(value.callee.text === 'readerLink' && path.endsWith('/src/welcome/main.ts'))
	)
}

function checkCall(node, model, path) {
	const name = imported(node.callee, model, path)?.name ?? member(node.callee) ?? node.callee.text
	const receiver = node.callee.object?.text
	const args = Array.from(node.arguments.args)
	checkStorage(node, name, receiver, path)
	checkRemote(node, name, receiver, model, path)
	checkHtml(node, name, receiver, args, path)
	checkNavigation(node, name, receiver, args, model, path)
}

function checkStorage(node, name, receiver, path) {
	if (
		name === 'getItem' &&
		['sessionStorage', 'window.sessionStorage', 'globalThis.sessionStorage'].includes(receiver) &&
		!path.endsWith('/src/update.ts')
	)
		report(node, 'Keep session storage behind the build identifier check in update.ts.')
	if (name === 'parse' && receiver === 'JSON' && !path.endsWith('/src/validation.ts'))
		report(node, 'Use parseJson to keep parsed input unknown until runtime validation.')
	if (
		name === 'getItem' &&
		['localStorage', 'window.localStorage', 'globalThis.localStorage'].includes(receiver) &&
		!path.endsWith('/src/validation.ts') &&
		!path.endsWith('/src/backup.ts')
	)
		report(node, 'Use storedJson and validate the returned unknown value.')
}

function checkRemote(node, name, receiver, model, path) {
	if (
		name === 'json' ||
		(name === 'fetch' &&
			(!receiver || receiver === 'window' || receiver === 'globalThis') &&
			!path.endsWith('/src/net.ts') &&
			!path.endsWith('/src/update.ts'))
	)
		report(node, 'Read remote data through the bounded getJson or getText helpers.')
	if (
		(name === 'getJson' || (name === 'getText' && !path.endsWith('/src/net.ts'))) &&
		(node.typeArguments || !feedConsumer(node, model, path))
	)
		report(node, 'Pass the response to a feed parser without a type argument or cast.')
}

function checkHtml(node, name, receiver, args, path) {
	if (name === 'parseFromString') {
		const mime = args[1]?.text.replace(quotes, '')
		if (!xmlTypes.has(mime) && !(mime === 'image/svg+xml' && path.endsWith('/src/ui/dom.ts')))
			report(node, 'Extract text from HTML with htmlToText and reserve DOMParser for XML feeds.')
	}
	if (
		((name === 'write' || name === 'writeln') && receiver === 'document') ||
		name === 'insertAdjacentHTML' ||
		name === 'setHTMLUnsafe'
	)
		report(node, 'Use textContent or DOM nodes instead of an HTML string.')
}

function checkNavigation(node, name, receiver, args, model, path) {
	const attribute =
		name === 'setAttribute' ? args[0]?.text.replace(quotes, '')?.toLowerCase() : undefined
	if (attribute === 'srcdoc') report(node, 'Do not set HTML attributes from strings.')
	const navigation =
		(name === 'open' && receiver === 'window') ||
		((name === 'assign' || name === 'replace') &&
			(receiver === 'location' || receiver === 'window.location'))
	if (navigation || attribute === 'href' || attribute === 'src') {
		if (!checkedUrl(args[navigation ? 0 : 1], model, path))
			report(node, 'Validate the destination with safeUrl before navigation.')
	}
}

function checkRead(node, model, path) {
	const field = member(node)
	const receiver = node.object?.text
	const location = ['location', 'window.location', 'globalThis.location'].includes(receiver)
	if (location && field === 'pathname' && !path.endsWith('/src/project.ts'))
		report(node, 'Use currentPage or projectRoot to validate the page path.')
	if (!['cookie', 'search', 'value'].includes(field)) return
	const callee = argumentOf(node)?.callee
	const source = imported(callee, model, path)
	if (field === 'cookie' && ['document', 'window.document'].includes(receiver))
		checkCookie(node, model, path, callee, source)
	if (field === 'search' && location && !path.endsWith('/src/entry.ts')) {
		if (source?.name === 'navigationQuery' && source.from === 'route.ts') return
		report(node, 'Read query parameters through navigationQuery.')
	}
	if (field === 'value' && receiver === 'search') checkSearch(node, source)
}

function checkCookie(node, model, path, callee, source) {
	if (source?.name === 'parseCookies' && source.from === 'cookies.ts') return
	if (
		path.endsWith('/src/cookies.ts') &&
		callee?.text === 'parseCookies' &&
		binding(callee, model)?.isExported()
	)
		return
	report(node, 'Read cookies through parseCookies or readCookie.')
}

function checkSearch(node, source) {
	if (source?.name === 'searchText' && source.from === 'validation.ts') return
	if (source?.name === 'sourceSearch' && source.from === 'source-search.ts') return
	report(node, 'Read the search field through sourceSearch or searchText.')
}

function checkAssignment(node, model, path) {
	const property = member(node.left)
	if (
		property === 'cookie' &&
		['document', 'window.document'].includes(node.left.object?.text) &&
		!path.endsWith('/src/cookies.ts')
	)
		report(node, 'Write cookies through replaceCookie.')
	if (unsafeHtml.has(property))
		report(node, 'Use textContent or DOM nodes instead of an HTML string.')
	if (
		(property === 'href' || property === 'src' || property === 'location') &&
		!checkedUrl(node.right, model, path)
	)
		report(node, 'Validate link and image URLs with safeUrl before assigning them.')
}

export const inputBoundaries = defineRule({
	query: ast(
		'JS_CALL_EXPRESSION',
		'JS_ASSIGNMENT_EXPRESSION',
		'TS_AS_EXPRESSION',
		'TS_TYPE_ASSERTION_EXPRESSION',
		'JS_STATIC_MEMBER_EXPRESSION',
		'JS_COMPUTED_MEMBER_EXPRESSION',
		{ semantic: true }
	),
	run(node, { model, filePath }) {
		const path = filePath.replaceAll('\\', '/')
		if (node.kind === 'JS_CALL_EXPRESSION') {
			checkCall(node, model, path)
			return
		}
		if (node.kind === 'JS_ASSIGNMENT_EXPRESSION') {
			checkAssignment(node, model, path)
			return
		}
		if (
			node.kind === 'JS_STATIC_MEMBER_EXPRESSION' ||
			node.kind === 'JS_COMPUTED_MEMBER_EXPRESSION'
		) {
			checkRead(node, model, path)
			return
		}
		const value = origin(node.expression, model)
		if (member(value) === 'value')
			report(node, 'Validate form values before use instead of asserting a type.')
		if (
			value?.kind === 'JS_CALL_EXPRESSION' &&
			rawJson.has(imported(value.callee, model, path)?.name ?? value.callee.text)
		)
			report(node, 'Narrow unknown JSON with a runtime check instead of a type assertion.')
	},
})
