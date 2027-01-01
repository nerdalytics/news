import { describe, expect, it } from 'vitest'
import { hiddenCount, isHidden } from '../src/hidden.ts'
import { isRead } from '../src/reading/read-links.ts'
import { isBlocked, isFavorite, setBlocked, setFavorite, updateSettings } from '../src/settings.ts'
import { makeDeck, openInBrowser, row } from './deck-fixture.ts'

describe('swipeApplies', () => {
	it('allows next and previous only when more sources exist than fit the window', () => {
		const { deck } = makeDeck()
		const node = row({ url: 'https://applies.example/' })
		expect(deck.swipeApplies(node, 'next')).toBe(false)
		expect(deck.swipeApplies(node, 'previous')).toBe(false)
		deck.sync(['hn', 'github'])
		expect(deck.swipeApplies(node, 'next')).toBe(true)
		expect(deck.swipeApplies(node, 'previous')).toBe(true)
	})

	it('gates block and favorite on a site, comments on a comments link, the rest on a url', () => {
		const { deck } = makeDeck()
		const bare = row({})
		expect(deck.swipeApplies(bare, 'block')).toBe(false)
		expect(deck.swipeApplies(bare, 'favorite')).toBe(false)
		expect(deck.swipeApplies(bare, 'comments')).toBe(false)
		expect(deck.swipeApplies(bare, 'read')).toBe(false)
		const full = row({ url: 'https://full.example/', site: 'full.example' }, 'https://c.example/')
		expect(deck.swipeApplies(full, 'block')).toBe(true)
		expect(deck.swipeApplies(full, 'favorite')).toBe(true)
		expect(deck.swipeApplies(full, 'comments')).toBe(true)
		expect(deck.swipeApplies(full, 'read')).toBe(true)
		expect(deck.swipeApplies(full, 'hide')).toBe(true)
		expect(deck.swipeApplies(full, 'browser')).toBe(true)
	})
})

describe('swipeLabel', () => {
	it('flips between Block and Unblock with the stored state', () => {
		const { deck } = makeDeck()
		const node = row({ site: 'label-block.example' })
		expect(deck.swipeLabel(node, 'block')).toBe('Block')
		setBlocked('label-block.example', true)
		expect(deck.swipeLabel(node, 'block')).toBe('Unblock')
	})

	it('flips between Favorite and Remove favorite with the stored state', () => {
		const { deck } = makeDeck()
		const node = row({ site: 'label-fav.example' })
		expect(deck.swipeLabel(node, 'favorite')).toBe('Favorite')
		setFavorite('label-fav.example', true)
		expect(deck.swipeLabel(node, 'favorite')).toBe('Remove favorite')
	})

	it('shows the actions available to the reader', () => {
		const { deck } = makeDeck()
		const node = row({ url: 'https://label.example/' })
		expect(deck.swipeLabel(node, 'read')).toBe('Mark as read')
		expect(deck.swipeLabel(node, 'next')).toBe('Next')
	})
})

it('marks the url read and unread', () => {
	const { deck } = makeDeck()
	const url = 'https://read-swipe.example/'
	deck.swipe(row({ url }), 'read')
	expect(isRead(url)).toBe(true)
	deck.swipe(row({ url }), 'unread')
	expect(isRead(url)).toBe(false)
})

it('hides the url', () => {
	const { deck } = makeDeck()
	const url = 'https://hide-swipe.example/'
	deck.swipe(row({ url }), 'hide')
	expect(isHidden(url)).toBe(true)
	expect(hiddenCount()).toBe(1)
})

it('toggles block and favorite on the site', () => {
	const { deck } = makeDeck()
	const node = row({ url: 'https://toggle.example/', site: 'toggle.example' })
	deck.swipe(node, 'block')
	expect(isBlocked('toggle.example')).toBe(true)
	deck.swipe(node, 'block')
	expect(isBlocked('toggle.example')).toBe(false)
	deck.swipe(node, 'favorite')
	expect(isFavorite('toggle.example')).toBe(true)
	deck.swipe(node, 'favorite')
	expect(isFavorite('toggle.example')).toBe(false)
})

it('opens the comments link in a new tab when the setting says so', () => {
	updateSettings({ newTab: true })
	const { deck } = makeDeck()
	const node = row({ url: 'https://item.example/' }, 'https://comments.example/')
	deck.swipe(node, 'comments')
	expect(window.open).toHaveBeenCalledWith('https://comments.example/', '_blank', 'noopener')
})

it('delegates browser to openInBrowser', () => {
	const { deck } = makeDeck()
	const url = 'https://browser-swipe.example/'
	deck.swipe(row({ url }), 'browser')
	expect(openInBrowser).toHaveBeenCalledWith(url)
})

it('does nothing without a url', () => {
	const { deck, deckEl } = makeDeck()
	deck.sync(['hn'])
	deck.swipe(row({}), 'read')
	expect(openInBrowser).not.toHaveBeenCalled()
	expect(deckEl.querySelector<HTMLElement>('#source-hn')?.dataset.restyled).toBeUndefined()
})

it('restyles the columns after a row action', () => {
	const { deck, deckEl } = makeDeck()
	deck.sync(['hn'])
	deck.swipe(row({ url: 'https://restyle.example/' }), 'read')
	expect(deckEl.querySelector<HTMLElement>('#source-hn')?.dataset.restyled).toBe('1')
})
