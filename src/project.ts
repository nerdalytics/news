const DIRECTORY = /^\/(?:[a-zA-Z0-9_-]+\/)*$/

export function validPath(path: string): boolean {
	return DIRECTORY.test(path)
}

export function projectRoot(): URL {
	const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
	const base = new URL('.', location.href)
	if (manifest?.href && URL.canParse('.', manifest.href)) {
		const root = new URL('.', manifest.href)
		if (root.origin === location.origin && validPath(root.pathname)) return root
	}
	return validPath(base.pathname) ? base : new URL('/', location.origin)
}

export function currentPage(): string {
	const path = location.pathname
	if (validPath(path)) return path
	if (path.endsWith('/index.html') && validPath(path.slice(0, -'index.html'.length))) return path
	return projectRoot().pathname
}
