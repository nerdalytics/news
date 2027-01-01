import { expect, it, vi } from 'vitest'
import type { FeedItem } from '../src/sources/types.ts'
import { DAY, HOUR } from '../src/time.ts'
import { item } from './column-fixture.ts'
import {
	A,
	arrivalIndices,
	B,
	C,
	columnWith,
	flashingUrls,
	observer,
	seenUrls,
	unseenUrls,
	urls,
} from './column-visibility.ts'

it('keeps both age boundaries and undated articles, independently of keyword dimming', async () => {
	vi.useFakeTimers()
	const now = Date.now()
	const age = { min: 2 * HOUR, max: 28 * DAY }
	const dated = (url: string, elapsed: number) => ({ ...item(url), time: now - elapsed })
	const young = 'https://example.com/young'
	const old = 'https://example.com/old'
	const column = await columnWith([
		dated(young, age.min - 1),
		dated(A, age.min),
		dated(B, age.max),
		dated(old, age.max + 1),
		item(C),
	])
	const { setBlocklist } = await import('../src/settings.ts')
	setBlocklist('hn', { keywords: ['/a'], advanced: '', mode: 'dim', age })
	column.restyle()
	expect(urls(column, '.item:not([hidden])')).toEqual([A, B, C])
	expect(urls(column, '.item.is-blocked')).toEqual([A])
	column.setVisible(true)
	observer().intersect(young, old, A, B, C)
	expect(seenUrls()).toEqual([A, B, C])
	expect(column.hasUnseenItems()).toBe(false)
	const previous = column.itemUrls()
	vi.advanceTimersByTime(1)
	expect(urls(column, '.item:not([hidden])')).toEqual([young, A, C])
	expect(column.hasUnseenItems()).toBe(true)
	expect(column.hasNewUnseenItems(previous)).toBe(true)
	setBlocklist('hn', { keywords: ['/a'], advanced: '', mode: 'hide' })
	column.restyle()
	expect(urls(column, '.item:not([hidden])')).toEqual([young, B, old, C])
	expect(vi.getTimerCount()).toBe(0)
})

it('updates an empty age window and its unseen dot even before visiting the source', async () => {
	vi.useFakeTimers()
	const changed = vi.fn()
	localStorage.setItem(
		'thenews:blocklists:v1',
		JSON.stringify({
			hn: { keywords: [], advanced: '', age: { min: HOUR, max: 2 * HOUR } },
		})
	)
	const column = await columnWith([{ ...item(A), time: Date.now() }], 'hn', changed)
	expect(column.hasUnseenItems()).toBe(false)
	expect(column.el.querySelector('.notice:not([hidden])')?.textContent).toContain('age')
	changed.mockClear()
	vi.advanceTimersByTime(HOUR)
	expect(changed).toHaveBeenCalledOnce()
	expect(column.hasUnseenItems()).toBe(true)
	expect(column.el.querySelector('.notice:not([hidden])')).toBeNull()
	vi.advanceTimersByTime(HOUR + 1)
	expect(column.hasUnseenItems()).toBe(false)
	expect(vi.getTimerCount()).toBe(0)
})

it('expires articles after a four-week maximum and cancels pending updates on removal', async () => {
	vi.useFakeTimers()
	const column = await columnWith([{ ...item(A), time: Date.now() }])
	const { setBlocklist } = await import('../src/settings.ts')
	const max = 28 * DAY
	setBlocklist('hn', { keywords: [], advanced: '', mode: 'dim', age: { min: 0, max } })
	column.restyle()
	vi.advanceTimersByTime(max)
	expect(column.hasUnseenItems()).toBe(true)
	vi.advanceTimersByTime(1)
	expect(column.hasUnseenItems()).toBe(false)
	setBlocklist('hn', { keywords: [], advanced: '', mode: 'dim', age: { min: 0, max: 2 * max } })
	column.restyle()
	expect(vi.getTimerCount()).toBe(1)
	column.remove()
	expect(vi.getTimerCount()).toBe(0)
})

it('dims and de-novelties items matching a source keyword blocklist', async () => {
	const { setBlocklist } = await import('../src/settings.ts')
	setBlocklist('hn', { keywords: ['rust'], advanced: '', mode: 'dim' })
	const rusted: FeedItem = { id: '2', title: 'Rust 2.0 released', url: C }
	const column = await columnWith([rusted, item(A)])
	column.setVisible(true)
	observer().intersect(C, A)
	expect(unseenUrls(column)).toEqual([A])
	expect(flashingUrls(column)).toEqual([A])
	expect(seenUrls()).toEqual([C, A])
	expect(urls(column, '.item.is-blocked')).toEqual([C])
})

it('hides matching titles and URLs only in the source configured to hide them', async () => {
	const promotion = 'https://example.com/promo-code'
	const items = [{ ...item(A), title: 'Promo code' }, item(promotion), item(B)]
	localStorage.setItem(
		'thenews:blocklists:v1',
		JSON.stringify({ hn: { keywords: ['promo'], advanced: '', mode: 'hide' } })
	)
	const hn = await columnWith(items)
	expect(urls(hn, '.item[data-url]:not([hidden])')).toEqual([B])
	expect(urls(hn, '.item.is-blocked')).toEqual([A, promotion])
	const github = await columnWith(items, 'github')
	expect(urls(github, '.item[data-url]:not([hidden])')).toEqual([A, promotion, B])
	expect(urls(github, '.item.is-blocked')).toEqual([])
})

it('hides and restores existing matching rows when their blocklist mode changes', async () => {
	const column = await columnWith([{ ...item(A), title: 'Promo code' }, item(B)])
	const { setBlocklist } = await import('../src/settings.ts')
	setBlocklist('hn', { keywords: ['promo'], advanced: '', mode: 'hide' })
	column.restyle()
	expect(urls(column, '.item[data-url]:not([hidden])')).toEqual([B])
	setBlocklist('hn', { keywords: ['promo'], advanced: '', mode: 'dim' })
	column.restyle()
	expect(urls(column, '.item[data-url]:not([hidden])')).toEqual([A, B])
	expect(urls(column, '.item.is-blocked')).toEqual([A])
})

it.each([
	['dim', 'dim', ['domain', 'overlap', 'keyword', 'clean']],
	['dim', 'hide', ['domain', 'clean']],
	['hide', 'dim', ['keyword', 'clean']],
	['hide', 'hide', ['clean']],
] as const)(
	'keeps domain %s and blocklist %s independent while preserving manually hidden entries',
	async (blockedMode, mode, visible) => {
		const links = {
			domain: 'https://blocked.example/story',
			overlap: 'https://blocked.example/promo',
			keyword: 'https://example.com/promo',
			manual: A,
			clean: B,
		}
		localStorage.setItem('thenews:hidden:v1', JSON.stringify([links.manual]))
		const column = await columnWith(Object.values(links).map(item))
		const { updateSettings } = await import('../src/settings.ts')
		updateSettings({
			blocked: ['blocked.example'],
			blockedMode,
			blocklists: { hn: { keywords: ['promo'], advanced: '', mode } },
		})
		column.restyle()
		expect(urls(column, '.item[data-url]:not([hidden])')).toEqual(visible.map((key) => links[key]))
		expect(urls(column, '.item.is-blocked')).toEqual([links.domain, links.overlap, links.keyword])
	}
)

it('does not consume a blocklist match hidden before its queued intersection arrives', async () => {
	const column = await columnWith([{ ...item(A), title: 'Promo code' }, item(B)])
	column.setVisible(true)
	const queued = [...column.el.querySelectorAll('.item[data-url]')].map((target) => ({
		isIntersecting: true,
		target,
	}))
	const { setBlocklist } = await import('../src/settings.ts')
	setBlocklist('hn', { keywords: ['promo'], advanced: '', mode: 'hide' })
	column.restyle()
	observer().deliver(queued)
	expect(seenUrls()).toEqual([B])
	expect(urls(column, '.item.is-entering')).toEqual([B])
	expect(unseenUrls(column)).toEqual([B])
	expect(flashingUrls(column)).toEqual([B])
	expect(arrivalIndices(column)).toEqual(['', '0'])
	setBlocklist('hn', { keywords: ['promo'], advanced: '', mode: 'dim' })
	column.restyle()
	observer().intersect(A)
	expect(seenUrls()).toEqual([B, A])
	expect(urls(column, '.item.is-entering')).toEqual([A, B])
	expect(unseenUrls(column)).toEqual([B])
	expect(flashingUrls(column)).toEqual([B])
})
