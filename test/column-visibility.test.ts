import { expect, it } from 'vitest'
import { FakeObserver, item } from './column-fixture.ts'
import {
	A,
	B,
	C,
	columnWith,
	finishAnimation,
	flashingUrls,
	observer,
	seenUrls,
	unseenUrls,
	urls,
} from './column-visibility.ts'
import { requiredElement } from './required.ts'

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
	const row = requiredElement<HTMLElement>('.item', column.el)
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
