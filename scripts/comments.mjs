import { readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, matchesGlob } from 'node:path'
import { argv, stdout } from 'node:process'
import { scan, scanBlockComment } from './comments/javascript.mjs'

const WHITESPACE_PATTERN = /\s/

const ROOTS = ['app', 'src', 'scripts', 'test', 'welcome', '.github']
const SKIP = new Set(['node_modules', 'dist', '.git'])
const EXTENSIONS = ['.ts', '.tsx', '.mjs', '.js', '.jsx', '.json', '.css', '.html', '.yml', '.yaml']
const ACTION_VERSION = /^# v\d+\.\d+\.\d+$/
const SUPPRESSION = /^(?:\/\/|\/\*|<!--)\s*biome-ignore(?:-all|-start|-end)?\s+[^:]+:\s*\S/

export function isExempt(path, text) {
	return ACTION_VERSION.test(text) || (matchesGlob(path, 'test/**') && SUPPRESSION.test(text))
}

function walk(dir, out) {
	for (const name of readdirSync(dir)) {
		if (SKIP.has(name)) continue
		const path = join(dir, name)
		if (statSync(path).isDirectory()) walk(path, out)
		else if (EXTENSIONS.includes(extname(name))) out.push(path)
	}
	return out
}

function scanCssQuoted(src, i, line) {
	const n = src.length
	const q = src[i]
	let j = i + 1
	while (j < n && src[j] !== q) {
		if (src[j] === '\\') {
			j += 2
			continue
		}
		if (src[j] === '\n') line++
		j++
	}
	return { i: j < n ? j + 1 : j, line }
}

function scanCss(src, comments) {
	const n = src.length
	let i = 0
	let line = 1
	while (i < n) {
		const c = src[i]
		if (c === '\n') {
			line++
			i++
			continue
		}
		if (c === '/' && src[i + 1] === '*') {
			const r = scanBlockComment(src, i, line, comments)
			i = r.i
			line = r.line
			continue
		}
		if (c === "'" || c === '"') {
			const r = scanCssQuoted(src, i, line)
			i = r.i
			line = r.line
			continue
		}
		i++
	}
}

function scanHtml(src, comments) {
	let offset = 0
	let line = 1
	while (offset < src.length) {
		const startOffset = src.indexOf('<!--', offset)
		if (startOffset === -1) return
		const stop = src.indexOf('-->', startOffset + 4)
		const endOffset = stop < 0 ? src.length : stop + 3
		const text = src.slice(startOffset, endOffset)
		const startLine = line + src.slice(offset, startOffset).split('\n').length - 1
		line = startLine + text.split('\n').length - 1
		comments.push({ startLine, endLine: line, startOffset, endOffset, type: 'block', text })
		offset = endOffset
	}
}

const INLINE = /<(script|style)\b[^>]*>([\s\S]*?)<\/\1>/gi

function scanInline(src, comments) {
	const regions = []
	for (const match of src.matchAll(INLINE)) {
		const body = match[2]
		regions.push({
			kind: match[1].toLowerCase(),
			body,
			index: match.index + match[0].indexOf(body),
		})
	}
	for (const region of regions) {
		const found = []
		if (region.kind === 'style') scanCss(region.body, found)
		else scan(region.body, 0, 1, found, false)
		const base = src.slice(0, region.index).split('\n').length - 1
		for (const comment of found) {
			comments.push({
				...comment,
				startOffset: comment.startOffset + region.index,
				endOffset: comment.endOffset + region.index,
				startLine: comment.startLine + base,
				endLine: comment.endLine + base,
			})
		}
	}
}

function scanYaml(src, comments) {
	const n = src.length
	let i = 0
	let line = 1
	while (i < n) {
		const c = src[i]
		if (c === '\n') {
			line++
			i++
			continue
		}
		if (c === '"' || c === "'") {
			const r = scanCssQuoted(src, i, line)
			i = r.i
			line = r.line
			continue
		}
		if (c === '#' && (i === 0 || WHITESPACE_PATTERN.test(src[i - 1]))) {
			let j = i
			while (j < n && src[j] !== '\n') j++
			comments.push({
				startLine: line,
				endLine: line,
				startOffset: i,
				endOffset: j,
				type: 'line',
				text: src.slice(i, j),
			})
			i = j
			continue
		}
		i++
	}
}

export function extract(path) {
	const src = readFileSync(path, 'utf8')
	const comments = []
	const ext = extname(path)
	if (ext === '.css') scanCss(src, comments)
	else if (ext === '.html') {
		scanHtml(src, comments)
		scanInline(src, comments)
		comments.sort((a, b) => a.startOffset - b.startOffset)
	} else if (ext === '.yml' || ext === '.yaml') scanYaml(src, comments)
	else scan(src, 0, 1, comments, false)
	return comments
}

export function commentLines(comments) {
	return comments.reduce((sum, c) => sum + (c.endLine - c.startLine + 1), 0)
}

export function files() {
	const out = readdirSync('.').filter(
		(path) => EXTENSIONS.includes(extname(path)) && statSync(path).isFile()
	)
	for (const root of ROOTS) walk(root, out)
	return out.sort((a, b) => a.localeCompare(b))
}

if (import.meta.main) {
	const json = argv.includes('--json')
	const inventory = []
	let total = 0
	for (const path of files()) {
		const comments = extract(path)
		const lines = commentLines(comments)
		total += lines
		if (json) inventory.push({ path, lines, comments })
		else if (comments.length)
			stdout.write(`${String(lines).padStart(4)}  ${path}  (${comments.length})\n`)
	}
	if (json) stdout.write(`${JSON.stringify({ total, inventory }, null, 2)}\n`)
	else stdout.write(`\nTOTAL comment lines: ${total}\n`)
}
