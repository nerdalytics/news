function hasReaderData(): boolean {
	try {
		if (
			/(?:^|;\s*)thenews_(sources|newtab|swipe|theme|layout|desclines|status|blockedmode)=/.test(
				document.cookie
			)
		)
			return true
	} catch {}
	try {
		return Object.keys(localStorage).some((key) =>
			/^thenews:(stats|heat|read|seen|hidden|favorites|blocked|blocklists):v1(?:$|:)/.test(key)
		)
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
