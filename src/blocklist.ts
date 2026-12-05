import { getSettings } from './settings'

const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/g

export function escapeKeyword(keyword: string): string {
	return keyword.replace(REGEX_SPECIALS, '\\$&')
}

export function keywordsToPattern(keywords: readonly string[]): string {
	return keywords.map(escapeKeyword).join('|')
}

export function compileBlocklist(keywords: readonly string[], advanced: string): RegExp | null {
	const source = advanced.trim() !== '' ? advanced : keywordsToPattern(keywords)
	if (source === '') return null
	try {
		return new RegExp(source, 'i')
	} catch {
		return null
	}
}

export function blocklistFor(sourceId: string): RegExp | null {
	const blocklist = getSettings().blocklists[sourceId]
	if (!blocklist) return null
	return compileBlocklist(blocklist.keywords, blocklist.advanced)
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
