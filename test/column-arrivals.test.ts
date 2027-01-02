import { expect, it, vi } from 'vitest'
import { item } from './column-fixture.ts'
import {
	A,
	arrivalIndices,
	B,
	C,
	columnWith,
	entryIndices,
	finishAnimation,
	flashingUrls,
	observer,
	seenUrls,
	unseenUrls,
	urls,
} from './column-visibility.ts'
import { requiredElement } from './required.ts'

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
	const { isRead } = await import('../src/reading/read-links.ts')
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
	const { markRead, markUnread } = await import('../src/reading/read-links.ts')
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
	const row = requiredElement<HTMLElement>('.item', column.el)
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

it('restores a hidden fresh headline without replaying the flash or ignoring later reads', async () => {
	const column = await columnWith([item(A), item(B)])
	const { hide, unhide } = await import('../src/hidden.ts')
	const { markRead } = await import('../src/reading/read-links.ts')
	column.setVisible(true)
	observer().intersect(A, B)
	hide(A)
	hide(B)
	column.restyle()
	expect(unseenUrls(column)).toEqual([])
	unhide(A)
	unhide(B)
	markRead(B)
	column.restyle()
	expect(unseenUrls(column)).toEqual([A])
	expect(flashingUrls(column)).toEqual([])
})
