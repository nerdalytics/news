import { readFileSync, writeFileSync } from 'node:fs'
import { stdout } from 'node:process'
import { commentLines, extract, files, isExempt } from './comments.mjs'

const TRAILING_SPACE_PATTERN = /[ \t]+$/

function strip(src, comments) {
	let out = src
	for (const c of comments.toSorted((a, b) => b.startOffset - a.startOffset)) {
		const lineStart = out.lastIndexOf('\n', c.startOffset - 1) + 1
		let lineEnd = out.indexOf('\n', c.endOffset)
		if (lineEnd === -1) lineEnd = out.length
		const before = out.slice(lineStart, c.startOffset)
		const after = out.slice(c.endOffset, lineEnd)
		if (before.trim() === '' && after.trim() === '') {
			out = out.slice(0, lineStart) + out.slice(lineEnd + 1)
		} else if (after.trim() === '') {
			out = out.slice(0, c.startOffset).replace(TRAILING_SPACE_PATTERN, '') + out.slice(c.endOffset)
		} else {
			out = out.slice(0, c.startOffset) + out.slice(c.endOffset)
		}
	}
	return out
}

let removed = 0
let kept = 0
for (const path of files()) {
	const src = readFileSync(path, 'utf8')
	const comments = extract(path)
	const doomed = comments.filter((c) => !isExempt(path, c.text))
	kept += comments.length - doomed.length
	if (!doomed.length) continue
	removed += commentLines(doomed)
	writeFileSync(path, strip(src, doomed))
	stdout.write(`${String(doomed.length).padStart(3)} removed  ${path}\n`)
}
stdout.write(`\ncomment lines removed: ${removed}; functional comments kept: ${kept}\n`)
