const LETTER_PATTERN = /[A-Za-z]/
const IDENTIFIER_CHAR_PATTERN = /[A-Za-z0-9_$]/

const spaces = new Set([' ', '\t', '\r', '\n'])

function scanLineComment(src, i, line, comments) {
	const n = src.length
	let j = i + 2
	while (j < n && src[j] !== '\n') j++
	comments.push({
		startLine: line,
		endLine: line,
		startOffset: i,
		endOffset: j,
		type: 'line',
		text: src.slice(i, j),
	})
	return { i: j, line }
}

export function scanBlockComment(src, i, line, comments) {
	const n = src.length
	const startLine = line
	let j = i + 2
	while (j < n && !(src[j] === '*' && src[j + 1] === '/')) {
		if (src[j] === '\n') line++
		j++
	}
	const endLine = line
	j = j < n ? j + 2 : j
	comments.push({
		startLine,
		endLine,
		startOffset: i,
		endOffset: j,
		type: 'block',
		text: src.slice(i, j),
	})
	return { i: j, line }
}

function scanQuoted(src, i, line) {
	const n = src.length
	const q = src[i]
	let j = i + 1
	while (j < n) {
		if (src[j] === '\\') {
			if (src[j + 1] === '\n') line++
			j += 2
			continue
		}
		if (src[j] === q) {
			j++
			break
		}
		if (src[j] === '\n') line++
		j++
	}
	return { i: j, line }
}

function scanTemplate(src, i, line, comments) {
	const n = src.length
	let j = i + 1
	while (j < n) {
		if (src[j] === '\\') {
			if (src[j + 1] === '\n') line++
			j += 2
			continue
		}
		if (src[j] === '`') {
			j++
			break
		}
		if (src[j] === '\n') {
			line++
			j++
			continue
		}
		if (src[j] === '$' && src[j + 1] === '{') {
			const r = scan(src, j + 2, line, comments, true)
			j = r.i
			line = r.line
			continue
		}
		j++
	}
	return { i: j, line }
}

const REGEX_KEYWORDS = new Set([
	'return',
	'typeof',
	'case',
	'in',
	'of',
	'new',
	'delete',
	'void',
	'instanceof',
	'do',
	'else',
	'yield',
	'await',
	'throw',
	'var',
	'let',
	'const',
])

function skipFlags(src, index) {
	let end = index
	while (end < src.length && LETTER_PATTERN.test(src[end])) end++
	return end
}

function scanRegex(src, i) {
	let inClass = false
	for (let j = i + 1; j < src.length; j++) {
		const c = src[j]
		if (c === '\n') return 0
		if (c === '\\') {
			if (src[j + 1] === '\n') return 0
			j++
			continue
		}
		if (c === '[') inClass = true
		else if (c === ']') inClass = false
		else if (c === '/' && !inClass) return skipFlags(src, j + 1)
	}
	return 0
}

function scanToken(src, i, line, comments, previous) {
	const c = src[i]
	if (c === "'" || c === '"') return { ...scanQuoted(src, i, line), value: true }
	if (c === '`') return { ...scanTemplate(src, i, line, comments), value: true }
	if (c !== '/') return
	if (src[i + 1] === '/') return { ...scanLineComment(src, i, line, comments), value: false }
	if (src[i + 1] === '*') return { ...scanBlockComment(src, i, line, comments), value: false }
	if (previous !== 'op') return
	const end = scanRegex(src, i)
	if (end) return { i: end, line, value: true }
}

function endWord(state) {
	if (!state.word) return
	state.previous = REGEX_KEYWORDS.has(state.word) ? 'op' : 'value'
	state.word = ''
}

function endsInterpolation(state, char) {
	if (char === '{') state.depth++
	if (char !== '}') return false
	if (state.depth === 0) return true
	state.depth--
	return false
}

function punctuation(state, c, stopBrace) {
	if (stopBrace && endsInterpolation(state, c)) return true
	if (c !== '.') state.previous = c === ')' || c === ']' ? 'value' : 'op'
	return false
}

export function scan(src, i, line, comments, stopBrace) {
	const state = { previous: 'op', word: '', depth: 0 }
	while (i < src.length) {
		const c = src[i]
		if (IDENTIFIER_CHAR_PATTERN.test(c)) {
			state.word += c
			i++
			continue
		}
		const token = scanToken(src, i, line, comments, state.previous)
		endWord(state)
		if (token) {
			i = token.i
			line = token.line
			if (token.value) state.previous = 'value'
			continue
		}
		i++
		if (spaces.has(c)) {
			if (c === '\n') line++
			continue
		}
		if (punctuation(state, c, stopBrace)) return { i, line }
	}
	return { i, line }
}
