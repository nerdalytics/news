import { expect, it, vi } from 'vitest'
import { isRead } from '../src/reading/read-links.ts'
import { reading } from '../src/reading/source-history.ts'
import { updateSettings } from '../src/settings.ts'
import { recordRead, temperature } from '../src/temperature.ts'
import { currentTabId, makeDeck, row, wideDeck } from './deck-fixture.ts'
import { requiredElement } from './required.ts'

function column(deckEl: HTMLElement): HTMLElement {
	return deckEl.querySelector<HTMLElement>('#source-hn') as HTMLElement
}

it('attributes site actions to the clicked column rather than the selected tab', () => {
	const { deck, deckEl, tabsEl, onSite } = wideDeck()
	deck.setLayout('columns')
	deck.sync(['hn', 'github', 'devto'])
	const button = document.createElement('button')
	button.className = 'site'
	button.dataset.site = 'example.com'
	deckEl.querySelector('#source-github')?.append(button)
	button.click()
	expect(currentTabId(tabsEl)).toBe('hn')
	expect(onSite).toHaveBeenCalledWith('example.com', 'github')
})

it('records heat for swipe read, comments and browser but not unread', () => {
	updateSettings({ newTab: true })
	const { deck, deckEl } = makeDeck()
	deck.sync(['hn'])
	const host = column(deckEl)
	const attach = (comments?: string): HTMLElement => {
		const node = row({ url: 'https://heat.example/' }, comments)
		host.append(node)
		return node
	}
	deck.swipe(attach(), 'read')
	deck.swipe(attach('https://comments.example/'), 'comments')
	deck.swipe(attach(), 'browser')
	deck.swipe(attach(), 'unread')
	expect(temperature('hn', 'all')).toBe(3)
})

it('records heat on title and comments link clicks', () => {
	const { deck, deckEl } = makeDeck()
	deck.sync(['hn'])
	const host = column(deckEl)
	const title = document.createElement('a')
	title.className = 'title'
	title.href = 'https://title.example/'
	title.onclick = (event) => event.preventDefault()
	host.append(title)
	title.click()
	expect(isRead('https://title.example/')).toBe(true)
	expect(temperature('hn', 'all')).toBe(1)
	const comments = document.createElement('a')
	comments.className = 'comments'
	comments.href = 'https://comments.example/'
	comments.onclick = (event) => event.preventDefault()
	host.append(comments)
	comments.click()
	expect(temperature('hn', 'all')).toBe(2)
})

function attachRow(deckEl: HTMLElement, dataset: Record<string, string>): HTMLElement {
	const node = row(dataset)
	column(deckEl).append(node)
	return node
}

it('warms the source on favorite', () => {
	const { deck, deckEl } = makeDeck()
	deck.sync(['hn'])
	deck.swipe(attachRow(deckEl, { url: 'https://a.example/', site: 'a.example' }), 'favorite')
	expect(temperature('hn', 'all')).toBeCloseTo(0.5)
})

it('cools on block and cools more when a hide becomes permanent', () => {
	recordRead('hn')
	recordRead('hn')
	const { deck, deckEl } = makeDeck()
	deck.sync(['hn'])
	deck.swipe(attachRow(deckEl, { url: 'https://b.example/', site: 'b.example' }), 'block')
	expect(temperature('hn', 'all')).toBeCloseTo(1.5)
	deck.swipe(attachRow(deckEl, { url: 'https://c.example/' }), 'hide')
	expect(temperature('hn', 'all')).toBeCloseTo(1.5)
	window.dispatchEvent(new Event('pagehide'))
	expect(temperature('hn', 'all')).toBeCloseTo(0.75)
})

it('warms continuously while scrolling, capped at a full scroll', () => {
	const { deck, deckEl } = makeDeck()
	deck.sync(['hn'])
	Object.defineProperty(column(deckEl), 'scrollHeight', { value: 100, configurable: true })
	vi.stubGlobal('scrollY', 100)
	window.dispatchEvent(new Event('scroll'))
	expect(temperature('hn', 'all')).toBeCloseTo(0.5)
	vi.stubGlobal('scrollY', 200)
	window.dispatchEvent(new Event('scroll'))
	expect(temperature('hn', 'all')).toBeCloseTo(1)
	vi.stubGlobal('scrollY', 300)
	window.dispatchEvent(new Event('scroll'))
	expect(temperature('hn', 'all')).toBeCloseTo(1)
})

it('cools a source swiped past without scrolling', () => {
	recordRead('hn')
	const { deck } = makeDeck()
	deck.sync(['hn', 'github'])
	deck.swipe(row({ url: 'https://x.example/' }), 'next')
	expect(temperature('hn', 'all')).toBeCloseTo(0.9)
})

it('credits explicit reading gestures and title and discussion links to their actual sources', () => {
	reading.reset()
	const ids = ['hn', 'github', 'devto', 'mastodon', 'lemmy', 'wikipedia', 'showhn']
	reading.sync(ids)
	const { deck, deckEl } = makeDeck()
	deck.sync(ids)
	const assign = vi.fn()
	vi.stubGlobal('location', { ...location, assign })
	const sample = (id: string) => {
		const item = row(
			{ url: `https://example.org/${id}`, site: 'site.example.net' },
			'https://example.org/comments'
		)
		requiredElement(`#source-${id}`, deckEl).append(item)
		return item
	}
	for (const [id, action] of [
		['hn', 'read'],
		['github', 'browser'],
		['devto', 'comments'],
		['mastodon', 'favorite'],
		['showhn', 'hide'],
	] as const)
		deck.swipe(sample(id), action)
	expect(assign).toHaveBeenCalledExactlyOnceWith('https://example.org/comments')
	for (const [id, kind] of [
		['lemmy', 'title'],
		['wikipedia', 'comments'],
	] as const) {
		const link = requiredElement('a', sample(id))
		link.className = kind
		link.onclick = (e) => e.preventDefault()
		link.click()
	}
	expect(reading.report(ids).entries.map((e) => e.days)).toEqual([1, 1, 1, 1, 1, 1, 0])
	window.dispatchEvent(new Event('pagehide'))
	reading.reset()
})
