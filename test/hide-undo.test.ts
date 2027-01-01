import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { hiddenCount, hide, isHidden, showAllHidden, unhide } from '../src/hidden.ts'
import { recordHeat, recordRead, temperature } from '../src/temperature.ts'
import { makeDeck, row } from './deck-fixture.ts'
import { requiredElement } from './required.ts'

const first = 'https://example.org/first'
const second = 'https://example.org/second'
const earlier = 'https://example.org/earlier'
const notice = '.hide-notice:not([hidden])'
const undo = (): HTMLButtonElement =>
	requiredElement<HTMLButtonElement>(`${notice} button.hide-undo`)
const status = (): string => requiredElement(`${notice} .hide-status[role="status"]`).textContent

function feed() {
	const { deck, deckEl } = makeDeck()
	deck.sync(['hn', 'github'])
	const column = (id: string) => requiredElement<HTMLElement>(`#source-${id}`, deckEl)
	const attachRow = (id: string, url: string) => {
		const item = row({ url })
		column(id).append(item)
		return item
	}
	const hideArticle = (id: string, url: string) => deck.swipe(attachRow(id, url), 'hide')
	const restyles = () => ['hn', 'github'].map((id) => Number(column(id).dataset.restyled ?? 0))
	return { deck, attachRow, hideArticle, restyles }
}

beforeEach(() => {
	vi.useFakeTimers()
})

afterEach(() => {
	showAllHidden()
	vi.useRealTimers()
})

it('leaves invalid links and previously hidden articles out of the batch', () => {
	const { hideArticle } = feed()
	hide(earlier)
	hideArticle('hn', earlier)
	hideArticle('hn', 'invalid')
	expect(document.querySelector(notice)).toBeNull()
	expect(hiddenCount()).toBe(1)
})

it('announces distinct articles across sources and restores just the current batch in every column', () => {
	const { hideArticle, restyles } = feed()
	hide(earlier)
	hideArticle('hn', first)
	expect(isHidden(first)).toBe(true)
	expect(status()).toBe('Article hidden')
	expect(undo().textContent).toBe('Undo')
	expect(undo().type).toBe('button')
	hideArticle('github', first)
	expect(status()).toBe('Article hidden')
	hideArticle('github', second)
	expect(document.querySelectorAll(notice)).toHaveLength(1)
	expect(status()).toBe('2 articles hidden')
	expect(hiddenCount()).toBe(3)
	const before = restyles()
	undo().click()
	expect(restyles()).toEqual(before.map((count) => count + 1))
	expect(document.querySelector(notice)).toBeNull()
	expect(hiddenCount()).toBe(1)
	expect(isHidden(earlier)).toBe(true)
	expect(isHidden(first)).toBe(false)
	expect(isHidden(second)).toBe(false)
})

it('preserves low heat and a later read when Undo cancels the hide penalty', () => {
	const { deck, attachRow, hideArticle } = feed()
	recordHeat('hn', 0.25)
	hideArticle('hn', first)
	expect(temperature('hn', 'all')).toBe(0.25)
	deck.swipe(attachRow('hn', second), 'read')
	undo().click()
	expect(temperature('hn', 'all')).toBe(1.25)
	vi.advanceTimersByTime(8000)
	window.dispatchEvent(new Event('pagehide'))
	expect(temperature('hn', 'all')).toBe(1.25)
	expect(isHidden(first)).toBe(false)
})

it('waits eight seconds after the last hide and penalizes only the first source for each URL', () => {
	const { hideArticle } = feed()
	recordRead('hn')
	recordRead('github')
	hideArticle('hn', first)
	hideArticle('github', first)
	vi.advanceTimersByTime(7000)
	hideArticle('github', second)
	vi.advanceTimersByTime(7999)
	expect(status()).toBe('2 articles hidden')
	expect(temperature('hn', 'all')).toBe(1)
	expect(temperature('github', 'all')).toBe(1)
	vi.advanceTimersByTime(1)
	expect(document.querySelector(notice)).toBeNull()
	expect(hiddenCount()).toBe(2)
	expect(temperature('hn', 'all')).toBe(0.25)
	expect(temperature('github', 'all')).toBe(0.25)
	hideArticle('hn', earlier)
	undo().click()
	expect(hiddenCount()).toBe(2)
	expect(isHidden(earlier)).toBe(false)
})

it('pauses while Undo has focus and starts a fresh interval on blur', () => {
	const { hideArticle } = feed()
	recordRead('hn')
	hideArticle('hn', first)
	vi.advanceTimersByTime(7999)
	undo().focus()
	hideArticle('github', second)
	vi.advanceTimersByTime(16_000)
	expect(document.activeElement).toBe(undo())
	expect(status()).toBe('2 articles hidden')
	expect(temperature('hn', 'all')).toBe(1)
	undo().blur()
	vi.advanceTimersByTime(7999)
	expect(temperature('hn', 'all')).toBe(1)
	vi.advanceTimersByTime(1)
	expect(temperature('hn', 'all')).toBe(0.25)
	expect(document.querySelector(notice)).toBeNull()
})

it('settles pending hides once on pagehide even while Undo has focus', () => {
	const { hideArticle } = feed()
	recordRead('hn')
	recordRead('hn')
	hideArticle('hn', first)
	undo().focus()
	window.dispatchEvent(new Event('pagehide'))
	expect(document.querySelector(notice)).toBeNull()
	expect(isHidden(first)).toBe(true)
	expect(temperature('hn', 'all')).toBe(1.25)
	window.dispatchEvent(new Event('pagehide'))
	vi.advanceTimersByTime(8000)
	expect(temperature('hn', 'all')).toBe(1.25)
})

it('applies penalties only to articles that are still hidden and have a source', () => {
	const { deck, hideArticle } = feed()
	recordRead('hn')
	recordRead('github')
	hideArticle('hn', first)
	hideArticle('github', second)
	deck.swipe(row({ url: earlier }), 'hide')
	unhide(first)
	vi.advanceTimersByTime(8000)
	expect(temperature('hn', 'all')).toBe(1)
	expect(temperature('github', 'all')).toBe(0.25)
	expect(isHidden(earlier)).toBe(true)
})

it('dismisses the notice when Show all restores the articles and the deck refreshes', () => {
	const { deck, hideArticle } = feed()
	recordRead('hn')
	hideArticle('hn', first)
	showAllHidden()
	deck.restyle()
	expect(document.querySelector(notice)).toBeNull()
	vi.advanceTimersByTime(8000)
	expect(temperature('hn', 'all')).toBe(1)
})

it('skips the penalty even if Show all runs before the deck refreshes', () => {
	const { hideArticle } = feed()
	recordRead('hn')
	hideArticle('hn', first)
	showAllHidden()
	vi.advanceTimersByTime(8000)
	expect(temperature('hn', 'all')).toBe(1)
	expect(hiddenCount()).toBe(0)
	expect(document.querySelector(notice)).toBeNull()
})
