import { describe, expect, it, vi } from 'vitest'
import { currentTabId, makeDeck, row, visibleIds, wideDeck } from './deck-fixture.ts'
import { required } from './required.ts'

describe('next and previous stepping', () => {
	it('steps through the order, wraps at both ends and writes the hash', () => {
		const { deck, tabsEl } = makeDeck()
		deck.sync(['hn', 'github'])
		expect(currentTabId(tabsEl)).toBe('hn')
		deck.swipe(row({}), 'next')
		expect(location.hash).toBe('#github')
		expect(currentTabId(tabsEl)).toBe('github')
		deck.swipe(row({}), 'next')
		expect(location.hash).toBe('#hn')
		deck.swipe(row({}), 'previous')
		expect(location.hash).toBe('#github')
	})

	it('stays put with a single source', () => {
		const { deck } = makeDeck()
		deck.sync(['hn'])
		deck.swipe(row({}), 'next')
		expect(location.hash).toBe('')
	})
})

it('coalesces resize notifications and measures the latest width outside observer delivery', () => {
	let notifyResize!: () => void
	const frames: FrameRequestCallback[] = []
	const requestFrame = vi.fn((callback: FrameRequestCallback) => {
		frames.push(callback)
		return frames.length
	})
	vi.stubGlobal(
		'ResizeObserver',
		class {
			constructor(callback: () => void) {
				notifyResize = callback
			}
			observe = vi.fn()
		}
	)
	vi.stubGlobal('requestAnimationFrame', requestFrame)
	const { deck, deckEl } = makeDeck()
	let width = 1200
	deckEl.style.setProperty('--column-min', '400px')
	vi.spyOn(deckEl, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 0, width, 900))
	deck.setLayout('columns')
	deck.sync(['hn', 'github', 'devto', 'lemmy'])
	expect(visibleIds(deckEl)).toEqual(['hn', 'github', 'devto'])
	width = 800
	notifyResize()
	expect(visibleIds(deckEl)).toEqual(['hn', 'github', 'devto'])
	width = 400
	notifyResize()
	expect(requestFrame).toHaveBeenCalledTimes(1)
	required(frames.shift())(0)
	expect(visibleIds(deckEl)).toEqual(['hn'])
	width = 800
	notifyResize()
	expect(requestFrame).toHaveBeenCalledTimes(2)
	required(frames.shift())(16)
	expect(visibleIds(deckEl)).toEqual(['hn', 'github'])
})

it('selects a source explicitly even when all sources fit in columns', () => {
	const { deck, deckEl, tabsEl } = wideDeck()
	deck.setLayout('columns')
	deck.sync(['hn', 'github', 'devto'])
	deck.select('github')
	expect(currentTabId(tabsEl)).toBe('github')
	expect(location.hash).toBe('#github')
	expect(visibleIds(deckEl)).toEqual(['hn', 'github', 'devto'])
	deck.select('devto')
	expect(currentTabId(tabsEl)).toBe('devto')
	expect(location.hash).toBe('#devto')
})

it('ignores a selection outside the enabled source list', () => {
	const { deck, deckEl, tabsEl } = wideDeck()
	deck.setLayout('columns')
	deck.sync(['hn'])
	deck.select('hn')
	deck.select('github')
	deck.select('unknown')
	expect(currentTabId(tabsEl)).toBe('hn')
	expect(location.hash).toBe('#hn')
	expect(visibleIds(deckEl)).toEqual(['hn'])
})

it('keeps one selected source in focus mode even when several columns would fit', () => {
	const { deck, deckEl, tabsEl } = wideDeck()
	deck.sync(['hn', 'github', 'devto', 'lemmy'])
	expect(visibleIds(deckEl)).toEqual(['hn'])
	tabsEl.querySelector<HTMLElement>('.tab[data-id="devto"]')?.click()
	expect(visibleIds(deckEl)).toEqual(['devto'])
	expect(currentTabId(tabsEl)).toBe('devto')
	deck.sync(['hn', 'github', 'devto', 'lemmy'])
	expect(visibleIds(deckEl)).toEqual(['devto'])
})

it('fits columns to available width, includes the last source and wraps the window', () => {
	const { deck, deckEl, tabsEl } = wideDeck()
	deck.setLayout('columns')
	deck.sync(['hn', 'github', 'devto', 'lemmy'])
	expect(visibleIds(deckEl)).toEqual(['hn', 'github', 'devto'])
	tabsEl.querySelector<HTMLElement>('.tab[data-id="lemmy"]')?.click()
	expect(visibleIds(deckEl)).toEqual(['github', 'devto', 'lemmy'])
	expect(currentTabId(tabsEl)).toBe('lemmy')
	deck.swipe(row({}), 'next')
	expect(visibleIds(deckEl)).toEqual(['hn', 'github', 'devto'])
	expect(location.hash).toBe('#hn')
	deck.swipe(row({}), 'previous')
	expect(visibleIds(deckEl)).toEqual(['github', 'devto', 'lemmy'])
	expect(location.hash).toBe('#github')
})

it('retains the selected source and hash when switching reading layouts', () => {
	const { deck, deckEl, tabsEl } = wideDeck()
	deck.sync(['hn', 'github', 'devto', 'lemmy'])
	tabsEl.querySelector<HTMLElement>('.tab[data-id="lemmy"]')?.click()
	deck.setLayout('columns')
	expect(visibleIds(deckEl)).toEqual(['github', 'devto', 'lemmy'])
	expect(currentTabId(tabsEl)).toBe('lemmy')
	expect(location.hash).toBe('#lemmy')
	deck.setLayout('focus')
	expect(visibleIds(deckEl)).toEqual(['lemmy'])
	expect(currentTabId(tabsEl)).toBe('lemmy')
	expect(location.hash).toBe('#lemmy')
})

it('focuses the tab selected inside a visible column window when focus mode is restored', () => {
	const { deck, deckEl, tabsEl } = wideDeck()
	deck.setLayout('columns')
	deck.sync(['hn', 'github', 'devto', 'lemmy'])
	tabsEl.querySelector<HTMLElement>('.tab[data-id="github"]')?.click()
	expect(currentTabId(tabsEl)).toBe('github')
	deck.setLayout('focus')
	expect(visibleIds(deckEl)).toEqual(['github'])
	expect(location.hash).toBe('#github')
})
