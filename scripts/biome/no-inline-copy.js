import { ast, defineRule, registerDiagnostic } from '@biomejs/runtime/plugin'

const HTML_COPY =
	/(?:aria-(?:label|description|placeholder|valuetext|roledescription)|placeholder|alt|title)\s*=\s*["'][^"']*\p{L}/iu
const LABEL_MAP = /_(?:LABELS|DESCRIPTIONS)$/
const COPY_FUNCTION = /(?:Label|Message|Hint)$|^describe(?:Backup|Error)?$/
const VISIBLE_TEXT = /(?:^|>)[^<>]*\p{L}/u

const properties = new Set([
	'textContent',
	'innerText',
	'innerHTML',
	'outerHTML',
	'nodeValue',
	'title',
	'placeholder',
	'alt',
	'ariaLabel',
	'ariaPlaceholder',
	'ariaDescription',
	'ariaValueText',
	'ariaRoleDescription',
	'aria-label',
	'aria-description',
	'aria-valuetext',
	'aria-roledescription',
	'aria-placeholder',
])

const copyArguments = new Map([
	['el', [2]],
	['dialogCloseButton', [2]],
	['externalLink', [2]],
	['siteButton', [1]],
	['renderSwitch', [0]],
	['renderSwipeSelect', [1]],
	['metric', [0, 1, 2]],
	['domainMetric', [1]],
	['section', [0]],
	['disclosure', [0]],
	['addSteps', [1]],
	['save', [1, 2]],
	['message', [0]],
	['Option', [0]],
	['Text', [0]],
	['createTextNode', [0]],
	['setCustomValidity', [0]],
	['insertAdjacentText', [1]],
	['insertAdjacentHTML', [1]],
	['alert', [0]],
	['confirm', [0]],
	['prompt', [0]],
])
const children = new Set(['append', 'prepend', 'replaceChildren', 'replaceWith', 'before', 'after'])

function unquote(text) {
	return text.replace(/^['"`]|['"`]$/g, '')
}

function check(node, model, seen) {
	if (!node) return
	switch (node.kind) {
		case 'JSX_TEXT':
		case 'JSX_STRING':
		case 'JS_STRING_LITERAL_EXPRESSION':
		case 'JS_TEMPLATE_CHUNK_ELEMENT':
			if (VISIBLE_TEXT.test(node.text) || HTML_COPY.test(node.text))
				registerDiagnostic(
					node,
					'error',
					'Move interface text to src/i18n/*.json. Use m.section.key or message(m.section.key, values).'
				)
			return
		case 'JS_IDENTIFIER_EXPRESSION': {
			const binding = model.binding(node.name)?.syntax()
			const initializer = binding?.parent?.initializer?.expression
			if (!initializer || seen.has(binding.text)) return
			seen.add(binding.text)
			check(initializer, model, seen)
			return
		}
		case 'JS_TEMPLATE_EXPRESSION':
		case 'JS_ARRAY_EXPRESSION':
			for (const part of node.elements) check(part, model, seen)
			return
		case 'JSX_EXPRESSION_ATTRIBUTE_VALUE':
		case 'JSX_EXPRESSION_CHILD':
		case 'JS_TEMPLATE_ELEMENT':
		case 'JS_PARENTHESIZED_EXPRESSION':
		case 'TS_AS_EXPRESSION':
		case 'TS_SATISFIES_EXPRESSION':
		case 'TS_NON_NULL_ASSERTION_EXPRESSION':
			check(node.expression, model, seen)
			return
		case 'JS_CONDITIONAL_EXPRESSION':
			check(node.consequent, model, seen)
			check(node.alternate, model, seen)
			return
		case 'JS_LOGICAL_EXPRESSION':
			if (node.token('operatorToken')?.text !== '&&') check(node.left, model, seen)
			check(node.right, model, seen)
			return
		case 'JS_BINARY_EXPRESSION':
			if (node.token('operatorToken')?.text === '+') {
				check(node.left, model, seen)
				check(node.right, model, seen)
			}
	}
}

function inspectLabels(node, inspect) {
	const name = node.id.text
	const value = node.initializer?.expression
	if (name === 'SLOT_LABELS' || name === 'THEMES') {
		for (const pair of value?.elements ?? []) inspect(Array.from(pair.elements ?? [])[1])
	} else if (LABEL_MAP.test(name)) {
		for (const prop of value?.members ?? []) inspect(prop.value)
	}
}

function inspectReturn(node, inspect) {
	for (let parent = node.parent; parent; parent = parent.parent) {
		if (parent.kind === 'JS_ARROW_FUNCTION_EXPRESSION') return
		if (
			parent.kind === 'JS_FUNCTION_DECLARATION' ||
			parent.kind === 'JS_METHOD_CLASS_MEMBER' ||
			parent.kind === 'JS_FUNCTION_EXPRESSION'
		) {
			if (COPY_FUNCTION.test(parent.id?.text ?? parent.name?.text ?? '')) inspect(node.argument)
			return
		}
	}
}

function inspectProperty(node, inspect, filePath) {
	const key = unquote(node.name.text)
	if (
		key === 'tagline' ||
		properties.has(key) ||
		(key === 'label' &&
			(!filePath.replaceAll('\\', '/').includes('/sources/') || filePath.endsWith('types.ts')))
	)
		inspect(node.value)
}

function inspectArguments(node, inspect) {
	const name = node.callee.member?.text ?? node.callee.text
	const args = Array.from(node.arguments?.args ?? [])
	if (name === 'setAttribute' && args[0] && properties.has(unquote(args[0].text))) inspect(args[1])
	else if (children.has(name)) for (const arg of args) inspect(arg)
	else for (const i of copyArguments.get(name) ?? []) inspect(args[i])
}

export const noInlineCopy = defineRule({
	query: ast(
		'JSX_TEXT',
		'JSX_ATTRIBUTE',
		'JSX_EXPRESSION_CHILD',
		'JS_VARIABLE_DECLARATOR',
		'JS_RETURN_STATEMENT',
		'JS_ASSIGNMENT_EXPRESSION',
		'JS_CALL_EXPRESSION',
		'JS_NEW_EXPRESSION',
		'JS_PROPERTY_OBJECT_MEMBER',
		{ semantic: true }
	),
	run(node, { model, filePath }) {
		const inspect = (expression) => check(expression, model, new Set())
		switch (node.kind) {
			case 'JSX_TEXT':
			case 'JSX_EXPRESSION_CHILD':
				inspect(node)
				return
			case 'JSX_ATTRIBUTE':
				if (properties.has(node.name.text)) inspect(node.initializer?.value)
				return
			case 'JS_VARIABLE_DECLARATOR':
				inspectLabels(node, inspect)
				return
			case 'JS_RETURN_STATEMENT':
				inspectReturn(node, inspect)
				return
			case 'JS_ASSIGNMENT_EXPRESSION': {
				const name = node.left.member?.text
				if (name && properties.has(unquote(name)) && !node.left.object?.text.endsWith('.dataset'))
					inspect(node.right)
				return
			}
			case 'JS_PROPERTY_OBJECT_MEMBER':
				inspectProperty(node, inspect, filePath)
				return
			default:
				inspectArguments(node, inspect)
		}
	},
})
