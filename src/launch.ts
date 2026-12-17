import { navigationQuery, readerHash } from './route.ts'
import { sourceById } from './sources/index.ts'

export type Platform = 'apple' | 'android'

export function launchIntent(): { install?: Platform; picks?: string[] } {
	const url = new URL(location.href)
	const hash = readerHash(url.hash)
	url.search = navigationQuery(url.search)
	url.hash = sourceById(hash.slice(1)) ? hash : ''
	if (url.href !== location.href) history.replaceState(history.state, '', url)
	if (hash.startsWith('#pick=')) {
		const picks = hash
			.slice('#pick='.length)
			.split(',')
			.filter((id) => sourceById(id))
		return picks.length ? { picks } : {}
	}
	if (hash === '#install-apple' || hash === '#install-android')
		return { install: hash === '#install-apple' ? 'apple' : 'android' }
	return {}
}
