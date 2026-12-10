import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sourceById } from '../src/sources/index'
import type { FeedItem } from '../src/sources/types'
import { siteOf } from '../src/ui/column'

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
		const entries = this.targets
			.filter((t) => urls.includes((t as HTMLElement).dataset.url ?? ''))
			.map((target) => ({ isIntersecting: true, target }))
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
		const { Column } = await import('../src/ui/column')
		const { sourceById: byId } = await import('../src/sources/index')
		const column = new Column(
			byId(sourceId)!,
			() => {},
			() => {}
		)
		await column.activate()
		return column
	}

	it('shows the live fetch time for a browser source despite a stale hosted record', async () => {
		const column = await columnFor('hn', Date.now() - 8 * 3600 * 1000)
		expect(column.el.querySelector('.col-foot')?.textContent).toContain('Updated just now')
	})

	it('keeps showing the publish time for a hosted source', async () => {
		const column = await columnFor('lobsters', Date.now() - 2 * 3600 * 1000)
		expect(column.el.querySelector('.col-foot')?.textContent).toContain('Updated 2h ago')
	})
})

describe('Column novelty', () => {
	const A = 'https://example.com/a'
	const B = 'https://example.com/b'
	const C = 'https://example.com/c'

	beforeEach(() => {
		localStorage.clear()
		FakeObserver.all = []
		globalThis.IntersectionObserver = FakeObserver as unknown as typeof IntersectionObserver
	})

	afterEach(() => {
		vi.doUnmock('../src/cache')
		vi.resetModules()
	})

	async function columnWith(items: FeedItem[], sourceId = 'hn') {
		vi.resetModules()
		localStorage.setItem(
			`thenews:feed:v1:${sourceId}`,
			JSON.stringify({ fetchedAt: Date.now(), items })
		)
		const { Column } = await import('../src/ui/column')
		const { sourceById: byId } = await import('../src/sources/index')
		return new Column(
			byId(sourceId)!,
			() => {},
			() => {}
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

	function seenUrls(): string[] {
		return JSON.parse(localStorage.getItem('thenews:seen:v1:hn') ?? '[]')
	}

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
	})

	it('drops the highlights when the visit ends on app resume', async () => {
		const column = await columnWith([item(A), item(B)])
		column.setVisible(true)
		observer().intersect(A, B)
		expect(unseenUrls(column)).toEqual([A, B])
		column.endVisit()
		observer().intersect(A, B)
		expect(unseenUrls(column)).toEqual([])
	})

	it('marks nothing seen while the column is hidden', async () => {
		const column = await columnWith([item(A)])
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

	it('dims and de-novelties items matching a source keyword blocklist', async () => {
		const { setBlocklist } = await import('../src/settings')
		setBlocklist('hn', { keywords: ['rust'], advanced: '' })
		const rusted: FeedItem = { id: '2', title: 'Rust 2.0 released', url: C }
		const column = await columnWith([rusted, item(A)])
		column.setVisible(true)
		observer().intersect(C, A)
		expect(unseenUrls(column)).toEqual([A])
		expect(flashingUrls(column)).toEqual([A])
		expect(seenUrls()).toEqual([C, A])
		expect(urls(column, '.item.is-blocked')).toEqual([C])
	})

	it('drops the bold and flash when a site is blocked mid-visit', async () => {
		const column = await columnWith([item(A)])
		column.setVisible(true)
		observer().intersect(A)
		expect(unseenUrls(column)).toEqual([A])
		const { setBlocked } = await import('../src/settings')
		setBlocked('example.com', true)
		column.restyle()
		expect(unseenUrls(column)).toEqual([])
		expect(flashingUrls(column)).toEqual([])
		expect(urls(column, '.item.is-blocked')).toEqual([A])
	})

	it('keeps blocked items plain when a refresh repaints the visit', async () => {
		vi.resetModules()
		let current = { fetchedAt: Date.now(), items: [item(A)] }
		vi.doMock('../src/cache', () => ({
			peek: () => current,
			isFresh: () => true,
			refresh: () => Promise.resolve(current),
		}))
		const { Column } = await import('../src/ui/column')
		const { sourceById: byId } = await import('../src/sources/index')
		const column = new Column(
			byId('hn')!,
			() => {},
			() => {}
		)
		column.setVisible(true)
		observer().intersect(A)
		expect(unseenUrls(column)).toEqual([A])
		const { setBlocked } = await import('../src/settings')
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
		const { markRead } = await import('../src/read')
		markRead(A)
		column.restyle()
		expect(unseenUrls(column)).toEqual([])
		expect(flashingUrls(column)).toEqual([])
		expect(urls(column, '.item.is-read')).toEqual([A])
	})

	it('keeps read items plain when a refresh repaints the visit', async () => {
		vi.resetModules()
		let current = { fetchedAt: Date.now(), items: [item(A)] }
		vi.doMock('../src/cache', () => ({
			peek: () => current,
			isFresh: () => true,
			refresh: () => Promise.resolve(current),
		}))
		const { Column } = await import('../src/ui/column')
		const { sourceById: byId } = await import('../src/sources/index')
		const column = new Column(
			byId('hn')!,
			() => {},
			() => {}
		)
		column.setVisible(true)
		observer().intersect(A)
		expect(unseenUrls(column)).toEqual([A])
		const { markRead } = await import('../src/read')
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
		const { markRead } = await import('../src/read')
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
		vi.doMock('../src/cache', () => ({
			peek: () => current,
			isFresh: () => true,
			refresh: () => Promise.resolve(current),
		}))
		const { Column } = await import('../src/ui/column')
		const { sourceById: byId } = await import('../src/sources/index')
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
		expect(flashingUrls(column)).toEqual([])
		observer().intersect(B, C)
		expect(unseenUrls(column)).toEqual([B, C])
		expect(flashingUrls(column)).toEqual([C])
		column.setVisible(false)
		column.setVisible(true)
		observer().intersect(B, C)
		expect(unseenUrls(column)).toEqual([])
	})
})

describe('Column entrance', () => {
	beforeEach(() => {
		localStorage.clear()
		globalThis.IntersectionObserver = FakeObserver as unknown as typeof IntersectionObserver
	})

	afterEach(() => {
		vi.resetModules()
	})

	async function columnWithCache() {
		localStorage.setItem(
			'thenews:feed:v1:hn',
			JSON.stringify({ fetchedAt: Date.now(), items: [item('https://example.com/a')] })
		)
		const { Column } = await import('../src/ui/column')
		const { sourceById: byId } = await import('../src/sources/index')
		return new Column(
			byId('hn')!,
			() => {},
			() => {}
		)
	}

	it('does not play the entrance while the column is hidden', async () => {
		const column = await columnWithCache()
		await column.prefetch()
		expect(column.el.querySelector('.list.is-new')).toBe(null)
	})

	it('plays the entrance when a prefetched column becomes visible', async () => {
		const column = await columnWithCache()
		await column.prefetch()
		column.setVisible(true)
		expect(column.el.querySelector('.list.is-new')).not.toBe(null)
	})

	it('replays the entrance on every later visibility gain', async () => {
		const column = await columnWithCache()
		await column.prefetch()
		column.setVisible(true)
		column.el.querySelector('.list')?.classList.remove('is-new')
		column.setVisible(false)
		column.setVisible(true)
		expect(column.el.querySelector('.list.is-new')).not.toBe(null)
	})

	it('plays the entrance on a first render that happens in view', async () => {
		const column = await columnWithCache()
		column.setVisible(true)
		await column.activate()
		expect(column.el.querySelector('.list.is-new')).not.toBe(null)
	})

	it('holds the entrance until the running view transition finishes', async () => {
		const column = await columnWithCache()
		await column.prefetch()
		let finish!: () => void
		const finished = new Promise<void>((resolve) => {
			finish = resolve
		})
		Object.defineProperty(document, 'activeViewTransition', {
			configurable: true,
			value: { finished },
		})
		column.setVisible(true)
		expect(column.el.querySelector('.list.is-new')).toBe(null)
		finish()
		await finished
		await Promise.resolve()
		expect(column.el.querySelector('.list.is-new')).not.toBe(null)
		Reflect.deleteProperty(document, 'activeViewTransition')
	})
})
