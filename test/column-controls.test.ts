import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Feed } from '../src/cache.ts'
import { FakeObserver, item } from './column-fixture.ts'
import { required, requiredElement } from './required.ts'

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
	globalThis.IntersectionObserver = FakeObserver as unknown as typeof IntersectionObserver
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
	const column = new Column(required(byId('hn')), vi.fn(), vi.fn())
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
		const { column, refresh, reject } = await controlledColumn(hasCache ? cached : undefined, false)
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
	const homepage = requiredElement<HTMLAnchorElement>('.col-title a', column.el)
	const story = requiredElement<HTMLAnchorElement>('.title', column.el)
	const comments = requiredElement<HTMLAnchorElement>('.comments', column.el)
	column.setNewTab(true)
	expect([homepage.target, story.target, comments.target]).toEqual(['_blank', '_blank', '_blank'])
	column.setNewTab(false)
	expect([homepage.target, story.target, comments.target]).toEqual(['', '', ''])
})
