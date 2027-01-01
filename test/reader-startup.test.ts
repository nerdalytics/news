import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { replaceCookie } from '../src/cookies.ts'
import { required, requiredElement } from './required.ts'

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
	localStorage.clear()
})

const EDITION_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T/

function cachedReader() {
	const idle: Array<() => void> = []
	vi.stubGlobal('requestIdleCallback', (task: () => void) => idle.push(task))
	vi.stubGlobal('scrollTo', vi.fn())
	vi.stubGlobal('matchMedia', () => ({ matches: true }))
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe = vi.fn()
		}
	)
	document.documentElement.innerHTML = readFileSync('app/index.html', 'utf8')
	const themeColors = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
	for (const meta of themeColors) meta.media = meta.getAttribute('media') ?? ''
	const tabs = requiredElement<HTMLElement>('#tabs')
	tabs.scrollTo = vi.fn()
	const deck = requiredElement<HTMLElement>('#deck')
	const article = { id: 'one', title: 'Cached story', url: 'https://example.org/article' }
	localStorage.setItem(
		'thenews:feed:v1:hn',
		JSON.stringify({ fetchedAt: Date.now(), items: [article] })
	)
	replaceCookie('thenews_sources', 'hn.betalist')
	replaceCookie('thenews_theme', 'dark')
	const fetch = vi.fn().mockResolvedValue(
		Response.json({
			generatedAt: Date.now(),
			items: [{ ...article, title: 'Hosted story' }],
		})
	)
	vi.stubGlobal('fetch', fetch)
	const registerProperty = vi.fn()
	vi.stubGlobal('CSS', Object.assign(Object.create(CSS), { registerProperty }))
	const colors = () => [...themeColors].map((meta) => meta.content)
	return { idle, tabs, deck, colors, article, fetch, registerProperty }
}

function swipeLeft(row: HTMLElement): void {
	row.setPointerCapture = vi.fn()
	for (const [type, clientX] of [
		['pointerdown', 200],
		['pointermove', 100],
		['pointerup', 100],
	] as const) {
		row.dispatchEvent(
			new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 7, clientX })
		)
	}
}

function pullToRefresh(row: HTMLElement): void {
	for (const [type, clientY] of [
		['touchstart', 0],
		['touchmove', 300],
		['touchend', 300],
	] as const) {
		row.dispatchEvent(
			Object.assign(new Event(type, { bubbles: true }), { touches: [{ clientX: 0, clientY }] })
		)
	}
}

it('restores a cached reader, adds the enabled hosted feed when ready and saves swipes on page exit', async () => {
	const { idle, tabs, deck, colors, article, fetch, registerProperty } = cachedReader()
	await import('../src/main.ts')
	expect(registerProperty.mock.calls.map(([property]) => property.name)).toEqual([
		'--dx',
		'--column-min',
		'--micro',
	])
	const { m } = await import('../src/i18n/index.ts')
	const { updateSettings } = await import('../src/settings.ts')
	const { reading, READING_KEY } = await import('../src/reading/source-history.ts')
	expect(tabs.getAttribute('aria-label')).toBe(m.common.sources)
	expect(document.querySelector<HTMLTimeElement>('#edition-date')?.dateTime).toMatch(
		EDITION_TIMESTAMP
	)
	expect(document.documentElement.dataset.theme).toBe('dark')
	expect(colors()).toEqual(['#171917', '#171917'])
	expect(deck.querySelector('.title')?.textContent).toBe(article.title)
	expect(tabs.querySelector('[data-id="betalist"]')).toBeNull()
	expect(fetch).not.toHaveBeenCalled()
	for (const run of idle) run()
	await vi.waitFor(() => expect(tabs.querySelector('[data-id="betalist"]')).not.toBeNull())
	expect(fetch).toHaveBeenCalledExactlyOnceWith(
		expect.stringContaining('/data-betalist/feed.json'),
		expect.objectContaining({ priority: 'low' })
	)
	updateSettings({ theme: 'auto', descLines: 2, showStatus: false, swipe: { left: 'read' } })
	expect(document.documentElement.dataset.theme).toBeUndefined()
	expect(colors()).toEqual(['#f6f4ee', '#171917'])
	expect(document.body.dataset).toMatchObject({ desc: '2', status: 'off' })
	expect(deck.classList.contains('has-swipe')).toBe(true)
	const row = requiredElement<HTMLElement>('#source-hn .item', deck)
	swipeLeft(row)
	expect(row.classList.contains('is-read')).toBe(true)
	fetch.mockRejectedValueOnce(new Error('offline'))
	pullToRefresh(row)
	expect(document.querySelector('.pull.is-refreshing')).not.toBeNull()
	await vi.waitFor(() => expect(document.querySelector('.pull.is-refreshing')).toBeNull())
	expect(deck.querySelector('#source-hn .title')?.textContent).toBe(article.title)
	window.dispatchEvent(new Event('pagehide'))
	expect(JSON.parse(required(localStorage.getItem(READING_KEY))).sources.hn.days).toBe('1')
	localStorage.removeItem(READING_KEY)
	window.dispatchEvent(new StorageEvent('storage', { key: READING_KEY }))
	expect(reading.report(['hn']).entries[0]?.days).toBe(0)
	await vi.dynamicImportSettled()
}, 30_000)
