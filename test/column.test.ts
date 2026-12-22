import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Feed } from '../src/cache.ts'
import { deleteCookie } from '../src/cookies.ts'
import { sourceById } from '../src/sources/index.ts'
import type { FeedItem } from '../src/sources/types.ts'
import { DAY, HOUR } from '../src/time.ts'
import { siteOf } from '../src/ui/column.ts'

const item = (url: string): FeedItem => ({ id: '1', title: 'A title', url })

interface FakeEntry {
	isIntersecting: boolean
	target: Element
}

class FakeObserver {
	static all: FakeObserver[] = []
	private targets: Element[] = []
	private readonly cb: (entries: FakeEntry[]) => void
	constructor(cb: (entries: FakeEntry[]) => void) {
		this.cb = cb
		FakeObserver.all.push(this)
	}
	observe(target: Element): void {
		this.targets.push(target)
	}
	unobserve(target: Element): void {
		this.targets = this.targets.filter((t) => t !== target)
	}
	disconnect(): void {
		this.targets = []
	}
	intersect(...urls: string[]): void {
		const entries = urls.flatMap((url) =>
			this.targets
				.filter((target) => (target as HTMLElement).dataset.url === url)
				.map((target) => ({ isIntersecting: true, target }))
		)
		this.deliver(entries)
	}
	deliver(entries: FakeEntry[]): void {
		this.cb(entries)
	}
}

describe('siteOf', () => {
	const hn = sourceById('hn')!
	const github = sourceById('github')!

	it('returns the host a link aggregator entry points to', () => {
		expect(siteOf(item('https://www.slate.com/story'), hn)).toBe('slate.com')
		expect(siteOf(item('https://github.com/octo/thing'), hn)).toBe('github.com')
	})

	it('returns nothing when the link stays on the source', () => {
		expect(siteOf(item('https://news.ycombinator.com/item?id=1'), hn)).toBeUndefined()
		expect(siteOf(item('https://github.com/octo/thing'), github)).toBeUndefined()
	})
})

describe('Column status row', () => {
	beforeEach(() => {
		localStorage.clear()
		globalThis.IntersectionObserver = FakeObserver as unknown as typeof IntersectionObserver
	})

	afterEach(() => {
		vi.resetModules()
	})

	async function columnFor(sourceId: string, hostedRecord?: number) {
		if (hostedRecord !== undefined) {
			localStorage.setItem('thenews:hosted:v1', JSON.stringify({ [sourceId]: hostedRecord }))
		}
		localStorage.setItem(
			`thenews:feed:v1:${sourceId}`,
			JSON.stringify({ fetchedAt: Date.now(), items: [item('https://example.com/a')] })
		)
		const { Column } = await import('../src/ui/column.ts')
		const { sourceById: byId } = await import('../src/sources/index.ts')
		const column = new Column(
			byId(sourceId)!,
			() => {},
			() => {}
		)
		await column.activate()
		return column
	}

	it('marks the article language without changing reader controls or mixed feeds', async () => {
		const column = await columnFor('graffica')
		expect(column.el.querySelector('.title')?.getAttribute('lang')).toBe('es')
		expect(column.el.querySelector('.meta')?.hasAttribute('lang')).toBe(false)
		const mixed = await columnFor('github')
		expect(mixed.el.querySelector('.title')?.hasAttribute('lang')).toBe(false)
	})

	it('labels a cached breach in the UI language and keeps the original title', async () => {
		const column = await columnFor('hibp')
		expect(column.el.querySelector('.title')?.textContent).toBe('A title breach')
		expect(column.el.querySelector('.title')?.hasAttribute('lang')).toBe(false)
	})

	it('shows the live fetch time for a browser source despite a stale hosted record', async () => {
		const column = await columnFor('hn', Date.now() - 8 * 3600 * 1000)
		expect(column.el.querySelector('.col-foot')?.textContent).toContain('Updated just now')
	})

	it('keeps showing the publish time for a hosted source', async () => {
		const column = await columnFor('lobsters', Date.now() - 2 * 3600 * 1000)
		expect(column.el.querySelector('.col-foot')?.textContent).toContain('Updated 2 hours ago')
	})
})

describe('Column reading controls', () => {
	const cached: Feed = {
		fetchedAt: Date.now(),
		items: [
			{
				...item('https://example.com/cached'),
				comments: { count: 2, label: 'comments', url: 'https://example.com/comments' },
			},
		],
	}
	const updated: Feed = {
		fetchedAt: Date.now(),
		items: [{ ...item('https://example.com/updated'), id: '2' }],
	}

	beforeEach(() => {
		localStorage.clear()
		vi.resetModules()
	})

	afterEach(() => {
		vi.useRealTimers()
		vi.doUnmock('../src/cache.ts')
		vi.resetModules()
	})

	async function controlledColumn(feed: Feed | undefined, fresh: boolean) {
		let resolve!: (value: Feed) => void
		let reject!: (error: Error) => void
		const pending = new Promise<Feed>((accept, fail) => {
			resolve = accept
			reject = fail
		})
		const refresh = vi.fn(() => pending)
		vi.doMock('../src/cache.ts', () => ({ peek: () => feed, isFresh: () => fresh, refresh }))
		const { Column } = await import('../src/ui/column.ts')
		const { sourceById: byId } = await import('../src/sources/index.ts')
		const column = new Column(byId('hn')!, vi.fn(), vi.fn())
		return { column, refresh, resolve, reject }
	}

	it('keeps article swipes available but omits domain actions on a source’s own story', async () => {
		const url = 'https://news.ycombinator.com/item?id=1'
		const { column } = await controlledColumn(
			{
				fetchedAt: Date.now(),
				items: [
					{ ...item(url), description: 'Discussion on Hacker News' },
					{ ...item('https://www.example.org/story'), id: '2' },
				],
			},
			true
		)
		await column.activate()
		const rows = column.el.querySelectorAll<HTMLElement>('.item')
		expect(rows[0]?.dataset.url).toBe(url)
		expect(rows[0]?.querySelector('.desc')?.textContent).toBe('Discussion on Hacker News')
		expect(rows[0]?.hasAttribute('data-site')).toBe(false)
		expect(rows[1]?.dataset.site).toBe('example.org')
	})

	it('keeps refreshing on demand without a source-header refresh button', async () => {
		const { column, refresh, resolve } = await controlledColumn(cached, true)
		expect(column.el.querySelector('.col-refresh')).toBeNull()
		await column.activate()
		expect(refresh).not.toHaveBeenCalled()
		const pending = column.refresh()
		expect(refresh).toHaveBeenCalledTimes(1)
		expect(column.el.getAttribute('aria-busy')).toBe('true')
		expect(column.el.querySelector<HTMLAnchorElement>('.title')?.href).toBe(cached.items[0]?.url)
		expect(column.refresh()).toBe(pending)
		resolve(updated)
		await pending
		expect(column.el.getAttribute('aria-busy')).toBe('false')
		expect(column.el.querySelector<HTMLAnchorElement>('.title')?.href).toBe(updated.items[0]?.url)
	})

	it('shares a pending stale-cache refresh and preserves cached stories while waiting', async () => {
		const { column, refresh, resolve } = await controlledColumn(cached, false)
		const pending = column.activate()
		expect(column.refresh()).toBe(pending)
		expect(refresh).toHaveBeenCalledTimes(1)
		expect(column.el.getAttribute('aria-busy')).toBe('true')
		expect(column.el.querySelector<HTMLAnchorElement>('.title')?.href).toBe(cached.items[0]?.url)
		resolve(updated)
		await pending
		expect(column.el.getAttribute('aria-busy')).toBe('false')
	})

	it.each([true, false])(
		'clears the busy state and keeps retry available after failure (cached: %s)',
		async (hasCache) => {
			const { column, refresh, reject } = await controlledColumn(
				hasCache ? cached : undefined,
				false
			)
			const pending = column.refresh()
			expect(column.el.getAttribute('aria-busy')).toBe('true')
			reject(new Error('offline'))
			await pending
			expect(column.el.getAttribute('aria-busy')).toBe('false')
			expect(column.el.querySelector('[role="status"]')?.textContent).toContain('Try again')
			expect(column.el.querySelector<HTMLAnchorElement>('.title')?.href).toBe(
				hasCache ? cached.items[0]?.url : undefined
			)
			expect(column.el.querySelector('.skeleton')).toBeNull()
			refresh.mockResolvedValueOnce(updated)
			column.el.querySelector<HTMLButtonElement>('[role="status"] button')?.click()
			await column.refresh()
			expect(refresh).toHaveBeenCalledTimes(2)
			expect(column.el.querySelector<HTMLAnchorElement>('.title')?.href).toBe(updated.items[0]?.url)
		}
	)

	it('applies new-tab changes to the source homepage as well as stories and comments', async () => {
		const { column } = await controlledColumn(cached, true)
		const homepage = column.el.querySelector<HTMLAnchorElement>('.col-title a')!
		const story = column.el.querySelector<HTMLAnchorElement>('.title')!
		const comments = column.el.querySelector<HTMLAnchorElement>('.comments')!
		column.setNewTab(true)
		expect([homepage.target, story.target, comments.target]).toEqual(['_blank', '_blank', '_blank'])
		column.setNewTab(false)
		expect([homepage.target, story.target, comments.target]).toEqual(['', '', ''])
	})
})

describe('Column novelty', () => {
	const A = 'https://example.com/a'
	const B = 'https://example.com/b'
	const C = 'https://example.com/c'

	beforeEach(async () => {
		localStorage.clear()
		await deleteCookie('thenews_blockedmode')
		FakeObserver.all = []
		globalThis.IntersectionObserver = FakeObserver as unknown as typeof IntersectionObserver
	})

	afterEach(() => {
		vi.doUnmock('../src/cache.ts')
		vi.resetModules()
		document.body.replaceChildren()
	})

	async function columnWith(items: FeedItem[], sourceId = 'hn', onUnseenChange = vi.fn()) {
		vi.resetModules()
		localStorage.setItem(
			`thenews:feed:v1:${sourceId}`,
			JSON.stringify({ fetchedAt: Date.now(), items })
		)
		const { Column } = await import('../src/ui/column.ts')
		const { sourceById: byId } = await import('../src/sources/index.ts')
		return new Column(
			byId(sourceId)!,
			() => {},
			() => {},
			onUnseenChange
		)
	}

	function observer(): FakeObserver {
		return FakeObserver.all.at(-1)!
	}

	function urls(column: { el: HTMLElement }, selector: string): Array<string | undefined> {
		return [...column.el.querySelectorAll<HTMLElement>(selector)].map((row) => row.dataset.url)
	}

	function unseenUrls(column: { el: HTMLElement }): Array<string | undefined> {
		return urls(column, '.item.is-unseen')
	}

	function flashingUrls(column: { el: HTMLElement }): Array<string | undefined> {
		return urls(column, '.item.is-flashing')
	}

	function arrivalIndices(column: { el: HTMLElement }): string[] {
		return [...column.el.querySelectorAll<HTMLElement>('.item[data-url]')].map((row) =>
			row.style.getPropertyValue('--arrival-index')
		)
	}

	function entryIndices(column: { el: HTMLElement }): string[] {
		return [...column.el.querySelectorAll<HTMLElement>('.item[data-url]')].map((row) =>
			row.style.getPropertyValue('--entry-index')
		)
	}

	function finishAnimation(row: HTMLElement, animationName: string): void {
		const event = new Event('animationend', { bubbles: true })
		Object.defineProperty(event, 'animationName', { value: animationName })
		row.dispatchEvent(event)
	}

	function seenUrls(): string[] {
		return JSON.parse(localStorage.getItem('thenews:seen:v1:hn') ?? '[]')
	}

	it('reports unseen entries until viewport observation has seen all eligible URLs', async () => {
		const changed = vi.fn()
		const column = await columnWith([item(A), item(B)], 'hn', changed)
		expect(column.hasUnseenItems()).toBe(true)
		expect(changed).toHaveBeenCalled()
		column.setVisible(true)
		observer().intersect(A)
		expect(column.hasUnseenItems()).toBe(true)
		changed.mockClear()
		observer().intersect(B)
		expect(column.hasUnseenItems()).toBe(false)
		expect(changed).toHaveBeenCalledTimes(1)
		const { isRead } = await import('../src/read.ts')
		expect(isRead(A)).toBe(false)
		expect(isRead(B)).toBe(false)
	})

	it('excludes filtered and hidden items while keeping read and seen independent', async () => {
		const blocked = 'https://blocked-dot.example/article'
		const hidden = 'https://hidden-dot.example/article'
		const filtered = 'https://filtered-dot.example/article'
		const changed = vi.fn()
		const column = await columnWith(
			[item(A), item(blocked), item(hidden), item(filtered)],
			'hn',
			changed
		)
		const { setBlocked, setBlocklist } = await import('../src/settings.ts')
		const { hide } = await import('../src/hidden.ts')
		const { markRead, markUnread } = await import('../src/read.ts')
		setBlocked('blocked-dot.example', true)
		hide(hidden)
		setBlocklist('hn', { keywords: ['filtered-dot'], advanced: '', mode: 'dim' })
		markRead(A)
		column.restyle()
		expect(column.hasUnseenItems()).toBe(true)
		column.setVisible(true)
		observer().intersect(A)
		expect(column.hasUnseenItems()).toBe(false)
		markUnread(A)
		column.restyle()
		expect(column.hasUnseenItems()).toBe(false)
		setBlocklist('hn', { keywords: [], advanced: '', mode: 'dim' })
		changed.mockClear()
		column.restyle()
		expect(column.hasUnseenItems()).toBe(true)
		expect(changed).toHaveBeenCalledTimes(1)
	})

	it('marks an item seen only when it scrolls into view', async () => {
		const column = await columnWith([item(A), item(B)])
		column.setVisible(true)
		observer().intersect(A)
		expect(unseenUrls(column)).toEqual([A])
		expect(seenUrls()).toEqual([A])
		observer().intersect(B)
		expect(unseenUrls(column)).toEqual([A, B])
		expect(seenUrls()).toEqual([A, B])
	})

	it('flashes an item when it enters view, not while below the fold', async () => {
		const column = await columnWith([item(A), item(B)])
		column.setVisible(true)
		observer().intersect(A)
		expect(flashingUrls(column)).toEqual([A])
		observer().intersect(B)
		expect(flashingUrls(column)).toEqual([A, B])
	})

	it('sequences new arrivals in reading order when observer entries arrive in reverse order', async () => {
		const column = await columnWith([item(A), item(B), item(C)])
		column.setVisible(true)
		observer().intersect(C, B, A)
		expect(arrivalIndices(column)).toEqual(['0', '1', '2'])
		expect(unseenUrls(column)).toEqual([A, B, C])
		expect(flashingUrls(column)).toEqual([A, B, C])
		expect(seenUrls()).toEqual([A, B, C])
	})

	it('leaves offscreen items unanimated and starts each later arrival group at zero', async () => {
		const D = 'https://example.com/d'
		const column = await columnWith([item(A), item(B), item(C), item(D)])
		await column.prefetch()
		expect(arrivalIndices(column)).toEqual(['', '', '', ''])
		expect(entryIndices(column)).toEqual(['', '', '', ''])
		expect(flashingUrls(column)).toEqual([])
		column.setVisible(true)
		observer().intersect(A)
		expect(arrivalIndices(column)).toEqual(['0', '', '', ''])
		expect(entryIndices(column)).toEqual(['0', '', '', ''])
		observer().intersect(C, B)
		expect(arrivalIndices(column)).toEqual(['0', '0', '1', ''])
		expect(entryIndices(column)).toEqual(['0', '0', '1', ''])
		expect(flashingUrls(column)).toEqual([A, B, C])
		expect(unseenUrls(column)).toEqual([A, B, C])
		expect(seenUrls()).toEqual([A, B, C])
	})

	it('does not reserve arrival positions for seen, read, blocked or keyword-filtered entries', async () => {
		const seen = 'https://example.com/seen'
		const read = 'https://example.com/read'
		const blocked = 'https://blocked.example/story'
		const filtered = 'https://example.com/filtered'
		localStorage.setItem('thenews:seen:v1:hn', JSON.stringify([seen]))
		localStorage.setItem('thenews:read:v1', JSON.stringify([read]))
		localStorage.setItem('thenews:blocked:v1', JSON.stringify(['blocked.example']))
		localStorage.setItem(
			'thenews:blocklists:v1',
			JSON.stringify({ hn: { keywords: ['filtered'], advanced: '' } })
		)
		const column = await columnWith([
			item(seen),
			item(read),
			item(blocked),
			item(filtered),
			item(A),
			item(B),
		])
		column.setVisible(true)
		observer().intersect(B, A, filtered, blocked, read, seen)
		expect(arrivalIndices(column)).toEqual(['', '', '', '', '0', '1'])
		expect(entryIndices(column)).toEqual(['0', '1', '2', '3', '4', '5'])
		expect(urls(column, '.item.is-entering')).toEqual([seen, read, blocked, filtered, A, B])
		expect(flashingUrls(column)).toEqual([A, B])
		expect(unseenUrls(column)).toEqual([A, B])
		expect(seenUrls()).toEqual([seen, read, blocked, filtered, A, B])
	})

	it('keeps below-fold items new across a reload', async () => {
		const first = await columnWith([item(A), item(B), item(C)])
		first.setVisible(true)
		observer().intersect(A)
		const second = await columnWith([item(A), item(B), item(C)])
		second.setVisible(true)
		observer().intersect(A, B, C)
		expect(unseenUrls(second)).toEqual([B, C])
	})

	it('drops the bold for seen items on a return visit', async () => {
		const column = await columnWith([item(A), item(B)])
		column.setVisible(true)
		observer().intersect(A, B)
		expect(unseenUrls(column)).toEqual([A, B])
		column.setVisible(false)
		column.setVisible(true)
		observer().intersect(A, B)
		expect(unseenUrls(column)).toEqual([])
		expect(flashingUrls(column)).toEqual([])
		expect(urls(column, '.item.is-entering')).toEqual([A, B])
	})

	it('finishes entrance and novelty independently without replaying either in the same visit', async () => {
		const column = await columnWith([item(A)])
		column.setVisible(true)
		observer().intersect(A)
		const row = column.el.querySelector<HTMLElement>('.item')!
		finishAnimation(row, 'row-in')
		expect(urls(column, '.item.is-entering')).toEqual([])
		expect(flashingUrls(column)).toEqual([A])
		finishAnimation(row, 'flashlight')
		expect(flashingUrls(column)).toEqual([])
		expect(unseenUrls(column)).toEqual([A])
		observer().intersect(A)
		expect(urls(column, '.item.is-entering')).toEqual([])
		expect(flashingUrls(column)).toEqual([])
		column.setVisible(false)
		column.setVisible(true)
		observer().intersect(A)
		expect(urls(column, '.item.is-entering')).toEqual([A])
		expect(unseenUrls(column)).toEqual([])
		expect(flashingUrls(column)).toEqual([])
	})

	it('does not consume an entry hidden before a queued intersection is delivered', async () => {
		const column = await columnWith([item(A), item(B)])
		column.setVisible(true)
		const { hide } = await import('../src/hidden.ts')
		hide(A)
		column.restyle()
		observer().intersect(A, B)
		expect(seenUrls()).toEqual([B])
		expect(urls(column, '.item.is-entering')).toEqual([B])
		expect(flashingUrls(column)).toEqual([B])
	})

	it.each([
		{ state: 'open', open: true, display: 'none' },
		{ state: 'closing', open: false, display: 'block' },
	])(
		'waits for an $state dialog to disappear before starting row motion or novelty',
		async ({ open, display }) => {
			const column = await columnWith([item(A), item(B)])
			const dialog = document.createElement('dialog')
			dialog.open = open
			dialog.style.display = display
			document.body.append(dialog)
			column.setVisible(true)
			observer().intersect(A)
			expect(seenUrls()).toEqual([])
			expect(urls(column, '.item.is-entering')).toEqual([])
			expect(flashingUrls(column)).toEqual([])
			expect(unseenUrls(column)).toEqual([])
			dialog.open = false
			dialog.style.display = 'none'
			column.observeRows()
			observer().intersect(A)
			expect(seenUrls()).toEqual([A])
			expect(urls(column, '.item.is-entering')).toEqual([A])
			expect(flashingUrls(column)).toEqual([A])
			expect(unseenUrls(column)).toEqual([A])
		}
	)

	it('keeps current-visit bold while covered and only introduces newly visible rows after uncovering', async () => {
		const column = await columnWith([item(A), item(B)])
		column.setVisible(true)
		observer().intersect(A)
		const row = column.el.querySelector<HTMLElement>('.item')!
		finishAnimation(row, 'row-in')
		finishAnimation(row, 'flashlight')
		const dialog = document.createElement('dialog')
		dialog.open = true
		dialog.style.display = 'block'
		document.body.append(dialog)
		column.observeRows()
		observer().intersect(A, B)
		expect(seenUrls()).toEqual([A])
		expect(unseenUrls(column)).toEqual([A])
		expect(urls(column, '.item.is-entering')).toEqual([])
		dialog.open = false
		dialog.style.display = 'none'
		column.observeRows()
		observer().intersect(A, B)
		expect(seenUrls()).toEqual([A, B])
		expect(unseenUrls(column)).toEqual([A, B])
		expect(urls(column, '.item.is-entering')).toEqual([B])
		expect(flashingUrls(column)).toEqual([B])
	})

	it('drops the highlights when the visit ends on app resume', async () => {
		const column = await columnWith([item(A), item(B)])
		column.setVisible(true)
		observer().intersect(A, B)
		expect(unseenUrls(column)).toEqual([A, B])
		column.endVisit()
		observer().intersect(A, B)
		expect(unseenUrls(column)).toEqual([])
		expect(flashingUrls(column)).toEqual([])
	})

	it('marks nothing seen while the column is hidden', async () => {
		const column = await columnWith([item(A)])
		column.observeRows()
		expect(FakeObserver.all).toHaveLength(0)
		expect(unseenUrls(column)).toEqual([])
		expect(seenUrls()).toEqual([])
		column.setVisible(true)
		observer().intersect(A)
		expect(unseenUrls(column)).toEqual([A])
	})

	it('does not bold or flash blocked items, but still marks them seen', async () => {
		const blocked = 'https://blocked.example/x'
		localStorage.setItem('thenews:blocked:v1', JSON.stringify(['blocked.example']))
		const column = await columnWith([item(blocked), item(A)])
		column.setVisible(true)
		observer().intersect(blocked, A)
		expect(unseenUrls(column)).toEqual([A])
		expect(flashingUrls(column)).toEqual([A])
		expect(seenUrls()).toEqual([blocked, A])
		expect(urls(column, '.item.is-blocked')).toEqual([blocked])
	})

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
			expect(urls(column, '.item[data-url]:not([hidden])')).toEqual(
				visible.map((key) => links[key])
			)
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

	it('keeps blocked items visible and dimmed by default', async () => {
		const blocked = 'https://blocked.example/x'
		localStorage.setItem('thenews:blocked:v1', JSON.stringify(['blocked.example']))
		const column = await columnWith([item(blocked), item(A)])
		expect(urls(column, '.item[data-url]:not([hidden])')).toEqual([blocked, A])
	})

	it('hides entries from blocked domains when the reader chooses to hide them', async () => {
		const blocked = 'https://blocked.example/x'
		localStorage.setItem('thenews:blocked:v1', JSON.stringify(['blocked.example']))
		const column = await columnWith([item(blocked), item(A)])
		const { updateSettings } = await import('../src/settings.ts')
		updateSettings({ blockedMode: 'hide' })
		column.restyle()
		expect(urls(column, '.item[data-url]:not([hidden])')).toEqual([A])
	})

	it('drops the bold and flash when a site is blocked mid-visit', async () => {
		const column = await columnWith([item(A)])
		column.setVisible(true)
		observer().intersect(A)
		expect(unseenUrls(column)).toEqual([A])
		const { setBlocked } = await import('../src/settings.ts')
		setBlocked('example.com', true)
		column.restyle()
		expect(unseenUrls(column)).toEqual([])
		expect(flashingUrls(column)).toEqual([])
		expect(urls(column, '.item.is-blocked')).toEqual([A])
	})

	it('keeps blocked items plain when a refresh repaints the visit', async () => {
		vi.resetModules()
		let current = { fetchedAt: Date.now(), items: [item(A)] }
		vi.doMock('../src/cache.ts', () => ({
			peek: () => current,
			isFresh: () => true,
			refresh: () => Promise.resolve(current),
		}))
		const { Column } = await import('../src/ui/column.ts')
		const { sourceById: byId } = await import('../src/sources/index.ts')
		const column = new Column(
			byId('hn')!,
			() => {},
			() => {}
		)
		column.setVisible(true)
		observer().intersect(A)
		expect(unseenUrls(column)).toEqual([A])
		const { setBlocked } = await import('../src/settings.ts')
		setBlocked('example.com', true)
		column.restyle()
		current = { fetchedAt: Date.now(), items: [item(A)] }
		await column.activate()
		expect(unseenUrls(column)).toEqual([])
		expect(urls(column, '.item.is-blocked')).toEqual([A])
	})

	it('does not bold or flash read items, but still marks them seen', async () => {
		localStorage.setItem('thenews:read:v1', JSON.stringify([A]))
		const column = await columnWith([item(A), item(B)])
		column.setVisible(true)
		observer().intersect(A, B)
		expect(unseenUrls(column)).toEqual([B])
		expect(flashingUrls(column)).toEqual([B])
		expect(seenUrls()).toEqual([A, B])
		expect(urls(column, '.item.is-read')).toEqual([A])
	})

	it('drops the bold and flash when an item is marked read mid-visit', async () => {
		const column = await columnWith([item(A)])
		column.setVisible(true)
		observer().intersect(A)
		expect(unseenUrls(column)).toEqual([A])
		const { markRead } = await import('../src/read.ts')
		markRead(A)
		column.restyle()
		expect(unseenUrls(column)).toEqual([])
		expect(flashingUrls(column)).toEqual([])
		expect(urls(column, '.item.is-read')).toEqual([A])
	})

	it('keeps read items plain when a refresh repaints the visit', async () => {
		vi.resetModules()
		let current = { fetchedAt: Date.now(), items: [item(A)] }
		vi.doMock('../src/cache.ts', () => ({
			peek: () => current,
			isFresh: () => true,
			refresh: () => Promise.resolve(current),
		}))
		const { Column } = await import('../src/ui/column.ts')
		const { sourceById: byId } = await import('../src/sources/index.ts')
		const column = new Column(
			byId('hn')!,
			() => {},
			() => {}
		)
		column.setVisible(true)
		observer().intersect(A)
		expect(unseenUrls(column)).toEqual([A])
		const { markRead } = await import('../src/read.ts')
		markRead(A)
		column.restyle()
		current = { fetchedAt: Date.now(), items: [item(A)] }
		await column.activate()
		expect(unseenUrls(column)).toEqual([])
		expect(urls(column, '.item.is-read')).toEqual([A])
	})

	it('does not bold or flash a URL already read via another source', async () => {
		const hn = await columnWith([item(A)])
		hn.setVisible(true)
		observer().intersect(A)
		expect(unseenUrls(hn)).toEqual([A])
		const { markRead } = await import('../src/read.ts')
		markRead(A)
		const github = await columnWith([item(A)], 'github')
		github.setVisible(true)
		observer().intersect(A)
		expect(urls(github, '.item.is-read')).toEqual([A])
		expect(unseenUrls(github)).toEqual([])
		expect(flashingUrls(github)).toEqual([])
	})

	it('keeps the visit bold and flashes only new arrivals on refresh', async () => {
		vi.resetModules()
		let current = { fetchedAt: Date.now(), items: [item(A), item(B)] }
		vi.doMock('../src/cache.ts', () => ({
			peek: () => current,
			isFresh: () => true,
			refresh: () => Promise.resolve(current),
		}))
		const { Column } = await import('../src/ui/column.ts')
		const { sourceById: byId } = await import('../src/sources/index.ts')
		const column = new Column(
			byId('hn')!,
			() => {},
			() => {}
		)
		column.setVisible(true)
		observer().intersect(A, B)
		expect(unseenUrls(column)).toEqual([A, B])
		current = { fetchedAt: Date.now(), items: [item(B), item(C)] }
		await column.activate()
		expect(unseenUrls(column)).toEqual([B])
		expect(flashingUrls(column)).toEqual([])
		expect(arrivalIndices(column)).toEqual(['', ''])
		observer().intersect(C, B)
		expect(unseenUrls(column)).toEqual([B, C])
		expect(flashingUrls(column)).toEqual([C])
		expect(arrivalIndices(column)).toEqual(['', '0'])
		expect(entryIndices(column)).toEqual(['', '0'])
		expect(urls(column, '.item.is-entering')).toEqual([C])
		column.setVisible(false)
		column.setVisible(true)
		observer().intersect(B, C)
		expect(unseenUrls(column)).toEqual([])
		expect(flashingUrls(column)).toEqual([])
	})

	it('ignores a queued intersection for an old row replaced during refresh', async () => {
		vi.resetModules()
		let current = { fetchedAt: Date.now(), items: [item(A), item(B), item(C)] }
		vi.doMock('../src/cache.ts', () => ({
			peek: () => current,
			isFresh: () => true,
			refresh: () => Promise.resolve(current),
		}))
		const { Column } = await import('../src/ui/column.ts')
		const { sourceById: byId } = await import('../src/sources/index.ts')
		const column = new Column(
			byId('hn')!,
			() => {},
			() => {}
		)
		column.setVisible(true)
		observer().intersect(A)
		const oldRow = column.el.querySelector<HTMLElement>(`.item[data-url="${B}"]`)!
		current = { fetchedAt: Date.now(), items: [item(A), item(C)] }
		await column.activate()
		observer().deliver([{ isIntersecting: true, target: oldRow }])
		expect(seenUrls()).toEqual([A])
		expect(unseenUrls(column)).toEqual([A])
		expect(flashingUrls(column)).toEqual([])
		expect(arrivalIndices(column)).toEqual(['', ''])
		observer().intersect(C)
		expect(seenUrls()).toEqual([A, C])
		expect(arrivalIndices(column)).toEqual(['', '0'])
	})

	it.each([
		[A, C],
		[A, B],
	])('recognizes a newly added unseen URL anywhere in the feed after %j', async (...previous) => {
		const column = await columnWith([item(A), item(B), item(C)])
		expect(column.hasNewUnseenItems(new Set(previous))).toBe(true)
		expect(column.itemUrls()).toEqual(new Set([A, B, C]))
		expect(seenUrls()).toEqual([])
	})

	it('preserves a whole-feed snapshot when unchanged items remain unseen or only reorder', async () => {
		const column = await columnWith([item(C), item(A), item(B)])
		expect(column.hasNewUnseenItems(new Set([A, B, C]))).toBe(false)
		expect(seenUrls()).toEqual([])
	})

	it.each(['seen', 'read', 'hidden', 'blocked', 'keyword'])(
		'ignores a new URL that is already %s when deciding whether to reset reading position',
		async (state) => {
			if (state === 'seen') localStorage.setItem('thenews:seen:v1:hn', JSON.stringify([B]))
			if (state === 'read') localStorage.setItem('thenews:read:v1', JSON.stringify([B]))
			if (state === 'hidden') localStorage.setItem('thenews:hidden:v1', JSON.stringify([B]))
			if (state === 'blocked')
				localStorage.setItem('thenews:blocked:v1', JSON.stringify(['example.com']))
			if (state === 'keyword') {
				localStorage.setItem(
					'thenews:blocklists:v1',
					JSON.stringify({ hn: { keywords: ['filtered'], advanced: '' } })
				)
			}
			const column = await columnWith([item(A), { ...item(B), title: 'Filtered item' }])
			expect(column.hasNewUnseenItems(new Set([A]))).toBe(false)
		}
	)

	it('uses this source’s seen history when detecting a new arrival', async () => {
		localStorage.setItem('thenews:seen:v1:github', JSON.stringify([B]))
		const column = await columnWith([item(A), item(B)])
		expect(column.hasNewUnseenItems(new Set([A]))).toBe(true)
	})
})
