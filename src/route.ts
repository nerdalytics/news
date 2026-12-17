import { parseCookies } from './cookies.ts'
import { MAX_URL_LENGTH } from './feed-input.mjs'
import { isLanguage } from './i18n/languages.ts'
import { validPath } from './project.ts'
import { isSourceId } from './validation.ts'

const READER_COOKIE_PATTERN =
	/^thenews_(sources|newtab|swipe|theme|layout|desclines|status|blockedmode)$/
const READER_DATA_PATTERN =
	/^thenews:(stats|heat|read|seen|hidden|favorites|blocked|blocklists):v1(?:$|:)/
const REFERENCE = /^[a-zA-Z0-9_.-]{1,64}$/
const WELCOME_ANCHORS = new Set(['#sources', '#top', '#privacy'])

function hasReaderCookie(): boolean {
	try {
		return Array.from(parseCookies(document.cookie).keys()).some((name) =>
			READER_COOKIE_PATTERN.test(name)
		)
	} catch {
		return false
	}
}

function hasReaderData(): boolean {
	if (hasReaderCookie()) return true
	try {
		return Object.keys(localStorage).some((key) => READER_DATA_PATTERN.test(key))
	} catch {
		return false
	}
}

export function navigationQuery(search: string): string {
	if (search.length > MAX_URL_LENGTH) return ''
	const fields = new Map<string, string>()
	for (const [key, value] of new URLSearchParams(search)) {
		if (fields.has(key)) continue
		if (key === 'debug' && (value === '' || value === '1')) fields.set(key, 'debug')
		if (key === 'lang' && (value === 'auto' || isLanguage(value))) fields.set(key, `lang=${value}`)
		if ((key === 'ref' || key === 'test') && REFERENCE.test(value))
			fields.set(key, `${key}=${value}`)
	}
	return fields.size ? `?${[...fields.values()].join('&')}` : ''
}

export function readerHash(hash: string): string {
	if (hash.length > MAX_URL_LENGTH) return ''
	if (hash === '#install-apple' || hash === '#install-android') return hash
	if (hash.startsWith('#pick=')) {
		const ids = new Set(hash.slice('#pick='.length).split(',').filter(isSourceId))
		return ids.size ? `#pick=${[...ids].join(',')}` : ''
	}
	return isSourceId(hash.slice(1)) ? hash : ''
}

export function destination(url: URL, standalone: boolean): URL {
	const search = navigationQuery(url.search)
	const welcome = WELCOME_ANCHORS.has(url.hash)
	const hash = welcome ? url.hash : readerHash(url.hash)
	const reader =
		!welcome &&
		(standalone || Boolean(hash) || new URLSearchParams(search).has('debug') || hasReaderData())
	const directory = new URL('.', url)
	const target = new URL(
		reader ? 'app/' : 'welcome/',
		validPath(directory.pathname) ? directory : url.origin
	)
	target.search = search
	target.hash = hash
	return target
}
