import { RE2JS } from 're2js'
import { hasControls } from './feed-input.mjs'
import { getSettings } from './settings.ts'
import { MAX_EXPRESSION, MAX_KEYWORDS, type SourceBlocklist } from './storage/settings-codecs.ts'

const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/g

export function escapeKeyword(keyword: string): string {
	return keyword.replace(REGEX_SPECIALS, '\\$&')
}

export function keywordsToPattern(keywords: readonly string[]): string {
	return keywords.map(escapeKeyword).join('|')
}

type Pattern = Pick<RegExp, 'test' | 'source' | 'flags'>

export function compileBlocklist(keywords: readonly string[], advanced: string): Pattern | null {
	if (advanced.length > MAX_EXPRESSION || hasControls(advanced)) return null
	if (advanced.trim() === '') {
		if (!keywords.length || keywords.join('\n').length > MAX_KEYWORDS) return null
		const source = keywordsToPattern(keywords)
		return source ? new RegExp(source, 'i') : null
	}
	try {
		const compiled = RE2JS.compile(RE2JS.translateRegExp(advanced), RE2JS.CASE_INSENSITIVE)
		return { source: advanced, flags: 'i', test: (input) => compiled.test(input) }
	} catch {
		return null
	}
}

const patterns = new WeakMap<SourceBlocklist, Pattern | null>()

export function blocklistFor(sourceId: string): Pattern | null {
	const blocklist = getSettings().blocklists[sourceId]
	if (!blocklist) return null
	const cached = patterns.get(blocklist)
	if (cached !== undefined) return cached
	const pattern = compileBlocklist(blocklist.keywords, blocklist.advanced)
	patterns.set(blocklist, pattern)
	return pattern
}

export function isKeywordBlocked(
	sourceId: string | undefined,
	title: string | undefined,
	url: string | undefined
): boolean {
	if (sourceId === undefined) return false
	const pattern = blocklistFor(sourceId)
	if (!pattern) return false
	return (title !== undefined && pattern.test(title)) || (url !== undefined && pattern.test(url))
}
