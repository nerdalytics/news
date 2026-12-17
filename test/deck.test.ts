import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hiddenCount, isHidden } from '../src/hidden.ts'
import { isRead } from '../src/read.ts'
import { reading } from '../src/reading.ts'
import {
	DESC_MAX,
	isBlocked,
	isFavorite,
	setBlocked,
	setFavorite,
	updateSettings,
} from '../src/settings.ts'
import { recordRead, temperature } from '../src/temperature.ts'
import { Deck } from '../src/ui/deck.ts'
import { openInBrowser } from '../src/ui/open.ts'

vi.mock('../src/ui/column.ts', () => ({
	Column: class {
		el: HTMLElement
		constructor(
			source: { id: string },
			_onSettled: () => void,
			_onSettings: (id: string) => void,
			onUnseenChange: () => void
		) {
			this.el = document.createElement('section')
			this.el.id = `source-${source.id}`
			this.el.addEventListener('unseen-change', onUnseenChange)
		}
		activate(): Promise<void> {
			if (this.el.dataset.loading === 'true') {
				return new Promise((resolve) => {
					this.el.addEventListener('feed-settled', () => resolve(), { once: true })
				})
			}
			return Promise.resolve()
		}
		refresh(): Promise<void> {
			return Promise.resolve()
		}
		prefetch(): Promise<void> {
			return Promise.resolve()
		}
		setVisible(visible: boolean): void {
			this.el.dataset.visible = String(visible)
		}
		endVisit(): void {}
		remove(): void {
			this.el.remove()
		}
		observeRows(): void {
			this.el.dataset.observed = String(Number(this.el.dataset.observed ?? '0') + 1)
		}
		restyle(): void {
			this.el.dataset.restyled = String(Number(this.el.dataset.restyled ?? '0') + 1)
		}
		itemUrls(): ReadonlySet<string> {
			return new Set<string>(JSON.parse(this.el.dataset.urls ?? '[]'))
		}
		hasUnseenItems(): boolean {
			return this.hasNewUnseenItems(new Set())
		}
		hasNewUnseenItems(previous: ReadonlySet<string>): boolean {
			const seen = new Set<string>(JSON.parse(this.el.dataset.seen ?? '[]'))
			return [...this.itemUrls()].some((url) => !previous.has(url) && !seen.has(url))
		}
		setNewTab(newTab: boolean): void {
			this.el.dataset.newTab = String(newTab)
		}
	},
}))
vi.mock('../src/ui/open.ts', () => ({ openInBrowser: vi.fn() }))

function makeDeck() {
	const deckEl = document.createElement('main')
	const tabsEl = document.createElement('nav')
	document.body.append(deckEl, tabsEl)
	const onManage = vi.fn()
	const onSite = vi.fn()
	const onJump = vi.fn()
	const onFirstSettled = vi.fn()
	const deck = new Deck({ deck: deckEl, tabs: tabsEl, onFirstSettled, onManage, onSite, onJump })
	return { deck, deckEl, tabsEl, onManage, onSite, onJump, onFirstSettled }
}

function row(dataset: { url?: string; site?: string }, commentsHref?: string): HTMLElement {
	const node = document.createElement('article')
	if (dataset.url) node.dataset.url = dataset.url
	if (dataset.site) node.dataset.site = dataset.site
	if (commentsHref) {
		const link = document.createElement('a')
		link.className = 'comments'
		link.href = commentsHref
		node.append(link)
	}
	return node
}

function currentTabId(tabsEl: HTMLElement): string | undefined {
	return tabsEl.querySelector<HTMLElement>('[aria-current="true"]')?.dataset.id
}

function visibleIds(deckEl: HTMLElement): string[] {
	return [...deckEl.querySelectorAll<HTMLElement>('[id^="source-"]:not([hidden])')].map((node) =>
		node.id.replace('source-', '')
	)
}

function wideDeck() {
	const result = makeDeck()
	result.deckEl.style.setProperty('--column-min', '400px')
	vi.spyOn(result.deckEl, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 1200, 900))
	return result
}

beforeEach(() => {
	vi.clearAllMocks()
	localStorage.clear()
	vi.stubGlobal(
		'matchMedia',
		vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
	)
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		}
	)
	vi.stubGlobal('scrollTo', vi.fn())
	Element.prototype.scrollTo = vi.fn()
	vi.spyOn(window, 'open').mockImplementation(() => null)
	updateSettings({
		theme: 'auto',
		layout: 'focus',
		newTab: false,
		descLines: DESC_MAX,
		showStatus: true,
		swipe: {},
		sources: [
			{ id: 'hn', enabled: true },
			{ id: 'github', enabled: true },
		],
	})
})

afterEach(() => {
	vi.restoreAllMocks()
	vi.unstubAllGlobals()
	Reflect.deleteProperty(Element.prototype, 'scrollTo')
	document.body.replaceChildren()
	localStorage.clear()
	location.hash = ''
})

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

describe('swipe effects', () => {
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
})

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

describe('reading layout', () => {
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
				observe() {}
			}
		)
		vi.stubGlobal('requestAnimationFrame', requestFrame)
		const { deck, deckEl } = makeDeck()
		let width = 1200
		deckEl.style.setProperty('--column-min', '400px')
		vi.spyOn(deckEl, 'getBoundingClientRect').mockImplementation(
			() => new DOMRect(0, 0, width, 900)
		)
		deck.setLayout('columns')
		deck.sync(['hn', 'github', 'devto', 'lemmy'])
		expect(visibleIds(deckEl)).toEqual(['hn', 'github', 'devto'])
		width = 800
		notifyResize()
		expect(visibleIds(deckEl)).toEqual(['hn', 'github', 'devto'])
		width = 400
		notifyResize()
		expect(requestFrame).toHaveBeenCalledTimes(1)
		frames.shift()!(0)
		expect(visibleIds(deckEl)).toEqual(['hn'])
		width = 800
		notifyResize()
		expect(requestFrame).toHaveBeenCalledTimes(2)
		frames.shift()!(16)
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
})

describe('source scroll restoration', () => {
	const A = 'https://example.com/a'
	const B = 'https://example.com/b'
	const C = 'https://example.com/c'

	function rememberedSource() {
		vi.stubGlobal('scrollY', 0)
		vi.stubGlobal(
			'scrollTo',
			vi.fn((options: ScrollToOptions) => vi.stubGlobal('scrollY', options.top ?? 0))
		)
		const result = makeDeck()
		result.deck.sync(['hn', 'github'])
		const hn = result.deckEl.querySelector<HTMLElement>('#source-hn')!
		const github = result.deckEl.querySelector<HTMLElement>('#source-github')!
		hn.dataset.urls = JSON.stringify([A, B])
		github.dataset.urls = JSON.stringify(['https://github.com/example/repo'])
		history.replaceState(null, '', '#hn')
		result.deck.showFromHash()
		const visit = (id: string): void => {
			result.tabsEl.querySelector<HTMLElement>(`.tab[data-id="${id}"]`)?.click()
		}
		vi.stubGlobal('scrollY', 360)
		visit('github')
		vi.stubGlobal('scrollY', 240)
		return { ...result, hn, github, visit }
	}

	async function settle(hn: HTMLElement): Promise<void> {
		delete hn.dataset.loading
		hn.dispatchEvent(new Event('feed-settled'))
		await Promise.resolve()
	}

	it('restores each source when the whole feed is unchanged, including unseen below-fold items', () => {
		const { visit } = rememberedSource()
		visit('hn')
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 360 })
		visit('github')
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 240 })
	})

	it.each([0, 1, 2])('resets for a new unseen entry inserted at index %d', (index) => {
		const { hn, visit } = rememberedSource()
		const items = [A, B]
		items.splice(index, 0, C)
		hn.dataset.urls = JSON.stringify(items)
		visit('hn')
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 0 })
	})

	it('keeps the saved position when existing entries only change rank', () => {
		const { hn, visit } = rememberedSource()
		hn.dataset.urls = JSON.stringify([B, A])
		visit('hn')
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 360 })
	})

	it('keeps the saved position when an already-seen entry rejoins the list', () => {
		const { hn, visit } = rememberedSource()
		hn.dataset.urls = JSON.stringify([C, A, B])
		hn.dataset.seen = JSON.stringify([C])
		visit('hn')
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 360 })
	})

	it('resets when activation receives a new middle entry after restoring cached content', async () => {
		const { hn, visit } = rememberedSource()
		hn.dataset.loading = 'true'
		visit('hn')
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 360 })
		hn.dataset.urls = JSON.stringify([A, C, B])
		await settle(hn)
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 0 })
	})

	it('leaves the reader in place when a delayed activation has no new entries', async () => {
		const { hn, visit } = rememberedSource()
		hn.dataset.loading = 'true'
		visit('hn')
		hn.dataset.urls = JSON.stringify([B, A])
		await settle(hn)
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 360 })
	})

	it('ignores a delayed result after the reader navigates to another source', async () => {
		const { hn, visit } = rememberedSource()
		hn.dataset.loading = 'true'
		visit('hn')
		visit('github')
		hn.dataset.urls = JSON.stringify([A, C, B])
		await settle(hn)
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 240 })
	})

	it('retains a new unseen arrival for the next visit when the reader had already scrolled', async () => {
		const { hn, visit } = rememberedSource()
		hn.dataset.loading = 'true'
		visit('hn')
		vi.stubGlobal('scrollY', 480)
		window.dispatchEvent(new Event('scroll'))
		hn.dataset.urls = JSON.stringify([A, C, B])
		await settle(hn)
		expect(scrollY).toBe(480)
		visit('github')
		visit('hn')
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 0 })
	})

	it('resets for a new unseen arrival when returning to the app', async () => {
		const { hn, visit } = rememberedSource()
		visit('hn')
		await Promise.resolve()
		const visibility = vi.spyOn(document, 'visibilityState', 'get')
		visibility.mockReturnValue('hidden')
		document.dispatchEvent(new Event('visibilitychange'))
		hn.dataset.urls = JSON.stringify([A, C, B])
		visibility.mockReturnValue('visible')
		document.dispatchEvent(new Event('visibilitychange'))
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 0 })
	})

	it('checks a delayed activation after returning to the app', async () => {
		const { hn, visit } = rememberedSource()
		visit('hn')
		await Promise.resolve()
		const visibility = vi.spyOn(document, 'visibilityState', 'get')
		visibility.mockReturnValue('hidden')
		document.dispatchEvent(new Event('visibilitychange'))
		hn.dataset.loading = 'true'
		visibility.mockReturnValue('visible')
		document.dispatchEvent(new Event('visibilitychange'))
		expect(scrollY).toBe(360)
		hn.dataset.urls = JSON.stringify([A, C, B])
		await settle(hn)
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 0 })
	})

	it('still resets when a shorter response clamps the document before activation settles', async () => {
		const { hn, visit } = rememberedSource()
		hn.dataset.loading = 'true'
		visit('hn')
		const scroller = document.scrollingElement ?? document.documentElement
		vi.spyOn(scroller, 'scrollHeight', 'get').mockReturnValue(1008)
		vi.spyOn(scroller, 'clientHeight', 'get').mockReturnValue(852)
		vi.stubGlobal('scrollY', 156)
		hn.dataset.urls = JSON.stringify([A, C])
		await settle(hn)
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 0 })
	})

	it.each([false, true])(
		'does not override a new user scroll before a delayed response (returns: %s)',
		async (returns) => {
			const { hn, visit } = rememberedSource()
			hn.dataset.loading = 'true'
			visit('hn')
			vi.stubGlobal('scrollY', 480)
			window.dispatchEvent(new Event('scroll'))
			if (returns) {
				vi.stubGlobal('scrollY', 360)
				window.dispatchEvent(new Event('scroll'))
			}
			hn.dataset.urls = JSON.stringify([A, C, B])
			await settle(hn)
			expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 360 })
			expect(scrollY).toBe(returns ? 360 : 480)
		}
	)

	it('ignores an outdated completion after leaving and returning to the same source', async () => {
		const { hn, visit } = rememberedSource()
		hn.dataset.loading = 'true'
		visit('hn')
		visit('github')
		visit('hn')
		vi.stubGlobal('scrollY', 500)
		window.dispatchEvent(new Event('scroll'))
		hn.dataset.urls = JSON.stringify([A, C, B])
		await settle(hn)
		expect(scrollY).toBe(500)
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 360 })
	})
})

describe('sync, tabs and hash', () => {
	it('keeps source tab nodes and keyboard focus across a same-order preference update', () => {
		const { deck, tabsEl } = makeDeck()
		deck.sync(['hn', 'github'])
		const tab = tabsEl.querySelector<HTMLAnchorElement>('.tab[data-id="github"]')!
		tab.focus()
		deck.sync(['hn', 'github'])
		deck.restyle()
		expect(tabsEl.querySelector('.tab[data-id="github"]')).toBe(tab)
		expect(document.activeElement).toBe(tab)
	})

	it('filters unknown ids, renders columns and tabs in order', () => {
		const { deck, deckEl, tabsEl } = makeDeck()
		deck.sync(['hn', 'zzz', 'github'])
		expect(Array.from(deckEl.children).map((node) => node.id)).toEqual([
			'source-hn',
			'source-github',
		])
		expect(
			Array.from(tabsEl.querySelectorAll<HTMLElement>('.tab')).map((node) => node.dataset.id)
		).toEqual(['hn', 'github'])
		expect(currentTabId(tabsEl)).toBe('hn')
	})

	it('shows the empty state and routes its button to onManage', () => {
		const { deck, deckEl, onManage } = makeDeck()
		deck.sync([])
		expect(deckEl.querySelector('.empty h2')?.textContent).toBe('All sources are off')
		deckEl.querySelector<HTMLButtonElement>('.empty button')?.click()
		expect(onManage).toHaveBeenCalledWith()
	})

	it('applies rapid one-column tab changes without waiting for a document transition', () => {
		const { deck, tabsEl } = makeDeck()
		deck.sync(['hn', 'github', 'devto'])
		const start = vi.fn()
		const previous = Object.getOwnPropertyDescriptor(document, 'startViewTransition')
		Object.defineProperty(document, 'startViewTransition', { configurable: true, value: start })
		try {
			tabsEl.querySelector<HTMLElement>('.tab[data-id="github"]')?.click()
			expect(currentTabId(tabsEl)).toBe('github')
			tabsEl.querySelector<HTMLElement>('.tab[data-id="devto"]')?.click()
			expect(currentTabId(tabsEl)).toBe('devto')
			expect(location.hash).toBe('#devto')
			expect(start).not.toHaveBeenCalled()
		} finally {
			if (previous) Object.defineProperty(document, 'startViewTransition', previous)
			else Reflect.deleteProperty(document, 'startViewTransition')
		}
	})

	it('switches source on tab click, hiding the previous column', () => {
		const { deck, deckEl, tabsEl } = makeDeck()
		deck.sync(['hn', 'github'])
		tabsEl.querySelector<HTMLElement>('.tab[data-id="github"]')?.click()
		expect(location.hash).toBe('#github')
		expect(deckEl.querySelector<HTMLElement>('#source-hn')?.hidden).toBe(true)
		expect(deckEl.querySelector<HTMLElement>('#source-github')?.hidden).toBe(false)
	})

	it('follows the hash to a known source and ignores unknown ones', async () => {
		const { deck, tabsEl } = makeDeck()
		deck.sync(['hn', 'github'])
		location.hash = '#github'
		await vi.waitFor(() => expect(currentTabId(tabsEl)).toBe('github'))
		location.hash = '#zzz'
		await new Promise((resolve) => {
			setTimeout(resolve, 0)
		})
		expect(currentTabId(tabsEl)).toBe('github')
	})

	it('focuses the next column when the current source is disabled', () => {
		const { deck, tabsEl } = makeDeck()
		deck.sync(['hn', 'github', 'devto'])
		tabsEl.querySelector<HTMLElement>('.tab[data-id="github"]')?.click()
		deck.sync(['hn', 'devto'])
		expect(currentTabId(tabsEl)).toBe('devto')
		expect(location.hash).toBe('#devto')
	})

	it('stays at the new last column when the disabled source was last', () => {
		const { deck, tabsEl } = makeDeck()
		deck.sync(['hn', 'github', 'devto'])
		tabsEl.querySelector<HTMLElement>('.tab[data-id="devto"]')?.click()
		deck.sync(['hn', 'github'])
		expect(currentTabId(tabsEl)).toBe('github')
		expect(location.hash).toBe('#github')
	})

	it('skips disabled neighbors when falling back to the left', () => {
		const { deck, tabsEl } = makeDeck()
		deck.sync(['hn', 'github', 'devto'])
		tabsEl.querySelector<HTMLElement>('.tab[data-id="devto"]')?.click()
		deck.sync(['hn'])
		expect(currentTabId(tabsEl)).toBe('hn')
		expect(location.hash).toBe('#hn')
	})

	it('selects a re-enabled source after its neighbor was selected on disable', () => {
		const { deck, deckEl, tabsEl } = makeDeck()
		deck.sync(['hn', 'github', 'devto'])
		deck.select('github')
		deck.sync(['hn', 'devto'])
		expect(currentTabId(tabsEl)).toBe('devto')
		expect(location.hash).toBe('#devto')
		deck.sync(['hn', 'github', 'devto'])
		expect(currentTabId(tabsEl)).toBe('devto')
		deck.select('github')
		expect(currentTabId(tabsEl)).toBe('github')
		expect(visibleIds(deckEl)).toEqual(['github'])
		expect(location.hash).toBe('#github')
	})

	it('uses the current reading order when picking the replacement source', () => {
		const { deck, tabsEl } = makeDeck()
		deck.sync(['hn', 'github', 'devto'])
		deck.select('github')
		deck.sync(['devto', 'github', 'hn'])
		deck.sync(['devto', 'hn'])
		expect(currentTabId(tabsEl)).toBe('hn')
		expect(location.hash).toBe('#hn')
	})

	it('keeps the selection when a different source is disabled', () => {
		const { deck, tabsEl } = makeDeck()
		deck.sync(['hn', 'github', 'devto'])
		deck.select('github')
		deck.sync(['github', 'devto'])
		expect(currentTabId(tabsEl)).toBe('github')
		expect(location.hash).toBe('#github')
	})

	it('clears the disabled selection when no sources remain', () => {
		const { deck, tabsEl } = makeDeck()
		deck.sync(['hn'])
		deck.select('hn')
		deck.sync([])
		expect(currentTabId(tabsEl)).toBeUndefined()
		expect(location.hash).toBe('')
	})

	it('preserves the startup deep link until the initial source list is ready', () => {
		history.replaceState(null, '', '#devto')
		const { deck, tabsEl } = makeDeck()
		deck.sync(['hn', 'github', 'devto'])
		expect(location.hash).toBe('#devto')
		deck.showFromHash()
		expect(currentTabId(tabsEl)).toBe('devto')
	})

	it('propagates setNewTab to every column', () => {
		const { deck, deckEl } = makeDeck()
		deck.sync(['hn', 'github'])
		deck.setNewTab(true)
		expect(deckEl.querySelector<HTMLElement>('#source-hn')?.dataset.newTab).toBe('true')
		expect(deckEl.querySelector<HTMLElement>('#source-github')?.dataset.newTab).toBe('true')
	})

	it('resumes observation on the selected source after the dialog finishes closing', async () => {
		const { deck, deckEl } = makeDeck()
		deck.sync(['hn', 'github'])
		const dialog = document.createElement('dialog')
		document.body.append(dialog)
		let finish!: () => void
		const finished = new Promise<void>((resolve) => {
			finish = resolve
		})
		Object.defineProperty(dialog, 'getAnimations', { value: () => [{ finished }] })
		dialog.dispatchEvent(new Event('close'))
		expect(deckEl.querySelector<HTMLElement>('#source-hn')?.dataset.observed).toBeUndefined()
		deck.select('github')
		finish()
		await vi.waitFor(() =>
			expect(deckEl.querySelector<HTMLElement>('#source-github')?.dataset.observed).toBe('1')
		)
		expect(deckEl.querySelector<HTMLElement>('#source-hn')?.dataset.observed).toBeUndefined()
	})
})

describe('read heat', () => {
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
})

describe('engagement heat', () => {
	function host(deckEl: HTMLElement): HTMLElement {
		return deckEl.querySelector<HTMLElement>('#source-hn') as HTMLElement
	}
	function attach(deckEl: HTMLElement, dataset: Record<string, string>): HTMLElement {
		const node = row(dataset)
		host(deckEl).append(node)
		return node
	}

	it('warms the source on favorite', () => {
		const { deck, deckEl } = makeDeck()
		deck.sync(['hn'])
		deck.swipe(attach(deckEl, { url: 'https://a.example/', site: 'a.example' }), 'favorite')
		expect(temperature('hn', 'all')).toBeCloseTo(0.5)
	})

	it('cools on block and cools more on hide', () => {
		recordRead('hn')
		recordRead('hn')
		const { deck, deckEl } = makeDeck()
		deck.sync(['hn'])
		deck.swipe(attach(deckEl, { url: 'https://b.example/', site: 'b.example' }), 'block')
		expect(temperature('hn', 'all')).toBeCloseTo(1.5)
		deck.swipe(attach(deckEl, { url: 'https://c.example/' }), 'hide')
		expect(temperature('hn', 'all')).toBeCloseTo(0.75)
	})

	it('warms continuously while scrolling, capped at a full scroll', () => {
		const { deck, deckEl } = makeDeck()
		deck.sync(['hn'])
		Object.defineProperty(host(deckEl), 'scrollHeight', { value: 100, configurable: true })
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
})

describe('source unseen indicator', () => {
	it('updates the dot without replacing a tab or clearing it on selection', () => {
		const { deck, deckEl, tabsEl } = makeDeck()
		deck.sync(['hn', 'github'])
		const column = deckEl.querySelector<HTMLElement>('#source-github')!
		const tab = tabsEl.querySelector<HTMLAnchorElement>('.tab[data-id="github"]')!
		expect(tab.classList.contains('has-unseen')).toBe(false)
		column.dataset.urls = JSON.stringify(['a', 'b'])
		column.dispatchEvent(new Event('unseen-change'))
		expect(tab.classList.contains('has-unseen')).toBe(true)
		expect(tab.getAttribute('aria-label')).toContain('has new articles')
		deck.select('github')
		expect(tab.getAttribute('aria-current')).toBe('true')
		expect(tab.classList.contains('has-unseen')).toBe(true)
		column.dataset.seen = JSON.stringify(['a'])
		column.dispatchEvent(new Event('unseen-change'))
		expect(tab.classList.contains('has-unseen')).toBe(true)
		column.dataset.seen = JSON.stringify(['a', 'b'])
		column.dispatchEvent(new Event('unseen-change'))
		expect(tab.classList.contains('has-unseen')).toBe(false)
		expect(tab.getAttribute('aria-label')).not.toContain('has new articles')
		expect(tabsEl.querySelector('.tab[data-id="github"]')).toBe(tab)
		column.dataset.urls = JSON.stringify(['a', 'b', 'c'])
		column.dispatchEvent(new Event('unseen-change'))
		expect(tab.classList.contains('has-unseen')).toBe(true)
	})
})

describe('tab badge pop', () => {
	it.each([true, false])(
		'returns to the top when reselecting a tab with reduced motion %s',
		(reduced) => {
			vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
			const { deck, tabsEl } = makeDeck()
			deck.sync(['hn', 'github'])
			vi.mocked(window.scrollTo).mockClear()
			tabsEl.querySelector<HTMLElement>('[aria-current=true]')!.click()
			expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
				behavior: reduced ? 'instant' : 'smooth',
				top: 0,
			})
			expect(location.hash).toBe('#hn')
		}
	)

	it('scrolls just far enough to reveal a selected tab beyond the right edge', () => {
		const { deck, tabsEl } = makeDeck()
		deck.sync(['hn', 'github'])
		const tab = tabsEl.querySelector<HTMLElement>('[data-id=github]')!
		Object.defineProperty(tabsEl, 'clientWidth', { value: 320 })
		Object.defineProperty(tab, 'offsetLeft', { value: 310 })
		Object.defineProperty(tab, 'offsetWidth', { value: 50 })
		tabsEl.scrollTo = vi.fn()
		deck.select('github')
		expect(tabsEl.scrollTo).toHaveBeenCalledExactlyOnceWith({ left: 52 })
	})

	it('pops on tap and clears when the animation ends', () => {
		const { deck, tabsEl } = makeDeck()
		deck.sync(['hn', 'github'])
		const tab = tabsEl.querySelector<HTMLElement>('.tab[data-id="github"]')
		tab?.click()
		expect(tab?.classList.contains('is-tapped')).toBe(true)
		tab?.querySelector('.badge')?.dispatchEvent(new Event('animationend', { bubbles: true }))
		expect(tab?.classList.contains('is-tapped')).toBe(false)
	})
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
		deckEl.querySelector(`#source-${id}`)!.append(item)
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
		const link = sample(id).querySelector('a')!
		link.className = kind
		link.onclick = (e) => e.preventDefault()
		link.click()
	}
	expect(reading.report(ids).entries.map((e) => e.days)).toEqual([1, 1, 1, 1, 1, 1, 0])
	reading.reset()
})
