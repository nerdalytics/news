const READER_COOKIE_PATTERN =
	/(?:^|;\s*)thenews_(sources|newtab|swipe|theme|layout|desclines|status|blockedmode)=/
const READER_DATA_PATTERN =
	/^thenews:(stats|heat|read|seen|hidden|favorites|blocked|blocklists):v1(?:$|:)/

function hasReaderData(): boolean {
	try {
		if (READER_COOKIE_PATTERN.test(document.cookie)) return true
	} catch {}
	try {
		return Object.keys(localStorage).some((key) => READER_DATA_PATTERN.test(key))
	} catch {
		return false
	}
}

export function destination(url: URL, standalone: boolean): URL {
	const reader = standalone || Boolean(url.hash) || url.searchParams.has('debug') || hasReaderData()
	const target = new URL(reader ? 'app/' : 'welcome/', url)
	target.search = url.search
	target.hash = url.hash
	return target
}
