import { afterEach, expect, it, vi } from 'vitest'
import { isRecent } from '../src/availability.ts'
import { peek } from '../src/cache.ts'
import { parseCookies, replaceCookie } from '../src/cookies.ts'
import { htmlToText, safeUrl } from '../src/format.ts'
import { launchIntent } from '../src/launch.ts'
import { projectRoot } from '../src/project.ts'
import { destination } from '../src/route.ts'
import { sourceSearch } from '../src/source-search.ts'
import { sourceById } from '../src/sources/index.ts'
import { readStats, recordClick } from '../src/stats.ts'
import {
	parseBlocked,
	parseBlocklists,
	parseDescLines,
	parseSwipe,
} from '../src/storage/settings-codecs.ts'
import { temperature } from '../src/temperature.ts'
import { openInBrowser } from '../src/ui/open.ts'
import { createUrlList } from '../src/url-list.ts'
import { required } from './required.ts'

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
	localStorage.clear()
	document.head.replaceChildren()
	history.replaceState(null, '', '/')
})

it('opens an article in Safari from an iOS home screen and in an isolated tab otherwise', () => {
	const assign = vi.fn()
	const open = vi.spyOn(window, 'open').mockReturnValue(null)
	vi.stubGlobal('location', { ...location, assign })
	const url = 'https://example.org/a?b=1#c'
	vi.stubGlobal('navigator', { standalone: true })
	openInBrowser(url)
	expect(assign).toHaveBeenCalledExactlyOnceWith(`x-safari-${url}`)
	expect(open).not.toHaveBeenCalled()
	vi.stubGlobal('navigator', { standalone: false })
	openInBrowser(url)
	expect(open).toHaveBeenCalledExactlyOnceWith(url, '_blank', 'noopener')
})

it('extracts plain feed text once and preserves boundaries between paragraphs', () => {
	expect(htmlToText('<p>R&amp;D<br>One</p><p>Two &amp;lt;</p><style>unused</style>')).toBe(
		'R&D One Two &lt;'
	)
	expect(htmlToText('<div>Use <em>Map</em>&lt;T&gt;.</div>')).toBe('Use Map<T>.')
})

it('accepts web links without embedded credentials or ambiguous separators', () => {
	const open = vi.spyOn(window, 'open').mockReturnValue(null)
	for (const url of [
		'https://name@example.com/',
		'https:/example.com',
		'https://example.com/\nnext',
		'https://example.com/\\path',
		'file:///read',
	]) {
		expect(safeUrl(url)).toBeUndefined()
		openInBrowser(url)
	}
	expect(open).not.toHaveBeenCalled()
	expect(safeUrl('https://example.org/a?b=1&c=2#d')).toBe('https://example.org/a?b=1&c=2#d')
})

it('keeps only usable articles and fields from a cached feed', () => {
	const url = 'https://example.org/story'
	const items = [
		null,
		{ title: 'Blank', url: '/relative' },
		{ title: '  ', url },
		{
			id: {},
			title: ' C++ <T> ',
			url,
			time: 1e30,
			score: { label: 'stars', value: '5' },
			comments: { url: 'file:///comments', count: 1 },
			description: 'First\nline',
			unknown: true,
		},
	]
	localStorage.setItem('thenews:feed:v1:test', JSON.stringify({ fetchedAt: 1, items }))
	expect(peek('test', 2)?.items).toEqual([
		{ id: url, url, title: 'C++ <T>', description: 'First line' },
	])
})

it('treats unusable and far future cache entries as missing', () => {
	const key = 'thenews:feed:v1:empty'
	localStorage.setItem(key, JSON.stringify({ fetchedAt: 1, items: [null] }))
	expect(peek('empty', 2)).toBeUndefined()
	localStorage.setItem(key, JSON.stringify({ fetchedAt: 1e12, items: [] }))
	expect(peek('empty', 2)).toBeUndefined()
	expect(isRecent(1e12, 2)).toBe(false)
})

it('bounds cookie values and rejects malformed fields independently', () => {
	const parsed = parseCookies(
		`one=a%20b;two=2;one=other;bad=%00; odd key=x; huge=${'x'.repeat(4097)}`
	)
	expect([...parsed]).toEqual([
		['one', 'a b'],
		['two', '2'],
	])
	const write = vi.spyOn(document, 'cookie', 'set').mockImplementation(() => undefined)
	replaceCookie('thenews_theme', 'dark', '/news/; other')
	replaceCookie('thenews_theme', 'a'.repeat(4097))
	expect(write).not.toHaveBeenCalled()
	expect(parseDescLines('2px')).toBe(4)
	expect(parseSwipe('left_hide_extra')).toEqual({})
})

it('keeps valid hosts and filter settings while discarding invalid keys', () => {
	expect(parseBlocked(['news.example', 'a..b', '-bad.test', '.', 'a-.org'])).toEqual([
		'news.example',
	])
	const parsed = parseBlocklists(
		JSON.parse(
			'{"constructor":{"keywords":["bad"]},"hn":{"age":{"min":0,"max":3600000,"other":true}}}'
		)
	)
	expect(Object.keys(parsed)).toEqual(['hn'])
	expect(required(parsed.hn).age).toEqual({ min: 0, max: 3600000 })
})

it('retains good statistics, temperatures and recent history beside corrupt data', () => {
	const all = { at: 1, opens: 1, refreshes: 0, clicks: 0, scroll: 0 }
	localStorage.setItem(
		'thenews:stats:v1',
		JSON.stringify({ hn: { all, day: { at: 1 } }, bad: null, constructor: { all } })
	)
	expect(readStats()).toEqual({ hn: { all } })
	recordClick('hn', 2)
	expect(required(required(readStats().hn).all).clicks).toEqual(1)
	localStorage.setItem(
		'thenews:heat:v1',
		JSON.stringify({ bad: null, hn: { at: 1, v: Array(7).fill(1) } })
	)
	expect(temperature('hn', 'all', 2)).toBe(1)
	localStorage.setItem(
		'history',
		JSON.stringify(['https://a.org/', 'https://b.org/', '/path', 'https://c.org/'])
	)
	const list = createUrlList('history', 2)
	list.add('file:///test')
	expect(list.size()).toBe(2)
	expect(list.has('https://b.org/')).toBe(true)
	expect(list.has('https://c.org/')).toBe(true)
})

it('keeps navigation on the project and forwards supported options only', () => {
	const url = new URL(
		'https://example.org/news/?lang=de&ref=friend&unknown=discard#pick=hn,hn,github'
	)
	expect(destination(url, false).href).toBe(
		'https://example.org/news/app/?lang=de&ref=friend#pick=hn,github'
	)
	expect(destination(new URL('?lang=unknown#bad/path', url), false).href).toBe(
		'https://example.org/news/welcome/'
	)
	const manifest = document.createElement('link')
	manifest.rel = 'manifest'
	manifest.href = 'https://other.example/manifest.webmanifest'
	document.head.append(manifest)
	expect(projectRoot().origin).toBe(location.origin)
})

it('consumes only known, unique picks and preserves the language', () => {
	history.replaceState(null, '', '/news/app/?lang=fr#pick=hn,unknown,hn,github')
	expect(launchIntent()).toEqual({ picks: ['hn', 'github'] })
	expect(location.hash).toBe('')
	expect(location.search).toBe('?lang=fr')
})

it('bounds multilingual search without treating plain text as markup', () => {
	const source = required(sourceById('hn'))
	expect(sourceSearch(`Hacker News${' '.repeat(256)}missing`).matches(source)).toBe(true)
	expect(sourceSearch('Hac\u202eker News').matches(source)).toBe(true)
})

it('stops reading an oversized response even without a length header', async () => {
	const { responseBytes } = await import('../src/feed-input.mjs')
	await expect(responseBytes(new Response('abcd'), 3)).rejects.toThrow('Response too large')
	const bytes = await responseBytes(new Response('café'), 5)
	expect(new TextDecoder().decode(bytes)).toBe('café')
})

it('applies the same advanced filter limits during editing and backup import', async () => {
	const { compileBlocklist } = await import('../src/blocklist.ts')
	const { exportBackup, parseBackup } = await import('../src/backup.ts')
	expect(compileBlocklist([], 'news|blog')?.test('News')).toBe(true)
	for (const advanced of ['a'.repeat(513), 'news(?=letter)']) {
		expect(compileBlocklist(['blog'], advanced)).toBeNull()
		localStorage.setItem(
			'thenews:blocklists:v1',
			JSON.stringify({ hn: { advanced, keywords: ['blog'] } })
		)
		expect(exportBackup).toThrow()
	}
	localStorage.setItem(
		'thenews:blocklists:v1',
		JSON.stringify({ hn: { advanced: 'news', keywords: [] } })
	)
	expect(parseBackup(exportBackup()).version).toBe(1)
})

it('keeps reset navigation on the same origin when the path starts with two slashes', async () => {
	const { currentPage } = await import('../src/project.ts')
	const local = new URL(location.href)
	local.pathname = '//other.example/path/'
	history.replaceState(null, '', local)
	expect(new URL(currentPage(), location.href).origin).toBe(location.origin)
})

it('only forwards valid story numbers from the discovery feed', async () => {
	const { default: stories } = await import('../src/sources/showhn.ts')
	const fetcher = vi
		.spyOn(window, 'fetch')
		.mockResolvedValueOnce(Response.json([123, 'abc', null, -1, 1.2, 456]))
		.mockResolvedValueOnce(Response.json({ hits: [] }))
	await stories.fetch({ priority: 'low' })
	const url = new URL(String(fetcher.mock.calls[1]?.[0]))
	expect(url.searchParams.get('tags')).toBe('(story,poll),(story_123,story_456)')
})
