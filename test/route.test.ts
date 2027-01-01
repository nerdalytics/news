import { afterEach, expect, it, vi } from 'vitest'
import { projectRoot } from '../src/project.ts'
import { destination } from '../src/route.ts'

const root = new URL('https://nerdalytics.github.io/news/')

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
	document.head.replaceChildren()
	localStorage.clear()
})

it('routes new visitors to welcome without initializing the reader', () => {
	localStorage.setItem('another-app', '{}')
	localStorage.setItem('thenews:hosted:v1', '{}')
	localStorage.setItem('thenews:feed:v1:hn', '{}')
	expect(destination(new URL('?ref=friend', root), false).href).toBe(`${root}welcome/?ref=friend`)
	expect(localStorage.length).toBe(3)
})

it('preserves installed launches, debug flags and source bookmarks', () => {
	expect(destination(root, true).pathname).toBe('/news/app/')
	for (const suffix of ['?debug', '#hn', '?debug&test=1#github']) {
		expect(destination(new URL(suffix, root), false).href).toBe(`${root}app/${suffix}`)
	}
})

it.each(['thenews_sources=-hn.-github', 'thenews_sources=hn.github', 'thenews_theme=dark'])(
	'recognizes saved preferences including all disabled sources (%s)',
	(cookie) => {
		vi.spyOn(document, 'cookie', 'get').mockReturnValue(`other=1; ${cookie}`)
		expect(destination(root, false).pathname).toBe('/news/app/')
	}
)

it.each([
	'stats:v1',
	'heat:v1',
	'seen:v1:hn',
	'favorites:v1',
	'blocklists:v1',
	'read:v1',
	'reading:v1',
	'hidden:v1',
	'blocked:v1',
])('recognizes %s even with missing cookies', (key) => {
	localStorage.setItem(`thenews:${key}`, '{}')
	expect(destination(root, false).pathname).toBe('/news/app/')
})

it('keeps pages reachable if storage access throws', () => {
	vi.spyOn(document, 'cookie', 'get').mockImplementation(() => {
		throw new Error('denied')
	})
	vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
		throw new Error('denied')
	})
	expect(destination(root, false).pathname).toBe('/news/welcome/')
	expect(destination(root, true).pathname).toBe('/news/app/')
})

it('uses the manifest directory for the original version file', () => {
	document.head.innerHTML = '<link rel="manifest" href="/news/manifest.webmanifest">'
	expect(new URL('version.json', projectRoot()).pathname).toBe('/news/version.json')
})
