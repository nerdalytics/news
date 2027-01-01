import { expect, it, vi } from 'vitest'
import { item } from './column-fixture.ts'
import {
	A,
	arrivalIndices,
	B,
	C,
	columnWith,
	entryIndices,
	flashingUrls,
	observer,
	seenUrls,
	unseenUrls,
	urls,
} from './column-visibility.ts'
import { required, requiredElement } from './required.ts'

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
		required(byId('hn')),
		() => undefined,
		() => undefined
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
	const { markRead } = await import('../src/reading/read-links.ts')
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
		required(byId('hn')),
		() => undefined,
		() => undefined
	)
	column.setVisible(true)
	observer().intersect(A)
	expect(unseenUrls(column)).toEqual([A])
	const { markRead } = await import('../src/reading/read-links.ts')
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
	const { markRead } = await import('../src/reading/read-links.ts')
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
		required(byId('hn')),
		() => undefined,
		() => undefined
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
		required(byId('hn')),
		() => undefined,
		() => undefined
	)
	column.setVisible(true)
	observer().intersect(A)
	const oldRow = requiredElement<HTMLElement>(`.item[data-url="${B}"]`, column.el)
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
