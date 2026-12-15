export type Platform = 'apple' | 'android'

export function launchIntent(): { install?: Platform; picks?: string[] } {
	const hash = location.hash
	if (hash !== '#install-apple' && hash !== '#install-android' && !hash.startsWith('#pick='))
		return {}
	history.replaceState(null, '', location.pathname + location.search)
	if (hash.startsWith('#pick=')) return { picks: hash.slice('#pick='.length).split(',') }
	return { install: hash === '#install-apple' ? 'apple' : 'android' }
}
