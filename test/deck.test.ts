import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hiddenCount, isHidden } from '../src/hidden'
import { isRead } from '../src/read'
import {
	DESC_MAX,
	isBlocked,
	isFavorite,
	setBlocked,
	setFavorite,
	updateSettings,
} from '../src/settings'
import { recordRead, temperature } from '../src/temperature'
import { Deck } from '../src/ui/deck'
import { SWIPE_LABELS } from '../src/ui/gestures'
import { openInBrowser } from '../src/ui/open'

vi.mock('../src/ui/column', () => ({
	Column: class {
		el: HTMLElement
		constructor(source: { id: string }) {
			this.el = document.createElement('section')
			this.el.id = `source-${source.id}`
		}
		activate(): Promise<void> {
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
		restyle(): void {
			this.el.dataset.restyled = String(Number(this.el.dataset.restyled ?? '0') + 1)
		}
		topItemId(): string | undefined {
			return this.el.dataset.topId
		}
		setNewTab(newTab: boolean): void {
			this.el.dataset.newTab = String(newTab)
		}
	},
}))
vi.mock('../src/ui/open', () => ({ openInBrowser: vi.fn() }))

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

	it('flips between Favorite and Unfavorite with the stored state', () => {
		const { deck } = makeDeck()
		const node = row({ site: 'label-fav.example' })
		expect(deck.swipeLabel(node, 'favorite')).toBe('Favorite')
		setFavorite('label-fav.example', true)
		expect(deck.swipeLabel(node, 'favorite')).toBe('Unfavorite')
	})

	it('uses the shared label for the remaining actions', () => {
		const { deck } = makeDeck()
		const node = row({ url: 'https://label.example/' })
		expect(deck.swipeLabel(node, 'read')).toBe(SWIPE_LABELS.read)
		expect(deck.swipeLabel(node, 'next')).toBe(SWIPE_LABELS.next)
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

	it('advances the selected source with Next even when all sources fit in columns', () => {
		const { deck, deckEl, tabsEl } = wideDeck()
		deck.setLayout('columns')
		deck.sync(['hn', 'github', 'devto'])
		deck.next()
		expect(currentTabId(tabsEl)).toBe('github')
		expect(location.hash).toBe('#github')
		expect(visibleIds(deckEl)).toEqual(['hn', 'github', 'devto'])
		deck.next()
		expect(currentTabId(tabsEl)).toBe('devto')
		expect(location.hash).toBe('#devto')
	})

	it('wraps Next from the last selected source while every column remains visible', () => {
		const { deck, deckEl, tabsEl } = wideDeck()
		deck.setLayout('columns')
		deck.sync(['hn', 'github', 'devto'])
		tabsEl.querySelector<HTMLElement>('.tab[data-id="devto"]')?.click()
		deck.next()
		expect(currentTabId(tabsEl)).toBe('hn')
		expect(location.hash).toBe('#hn')
		expect(visibleIds(deckEl)).toEqual(['hn', 'github', 'devto'])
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
		deck.next()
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

	it('restores a source scroll position until a new leading item arrives', () => {
		const { deck, deckEl, tabsEl } = makeDeck()
		deck.sync(['hn', 'github'])
		const hn = deckEl.querySelector<HTMLElement>('#source-hn')!
		const github = deckEl.querySelector<HTMLElement>('#source-github')!
		hn.dataset.topId = 'hn-first'
		github.dataset.topId = 'github-first'
		history.replaceState(null, '', '#hn')
		deck.showFromHash()
		vi.stubGlobal('scrollY', 360)
		tabsEl.querySelector<HTMLElement>('.tab[data-id="github"]')?.click()
		vi.stubGlobal('scrollY', 240)
		tabsEl.querySelector<HTMLElement>('.tab[data-id="hn"]')?.click()
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 360 })
		vi.stubGlobal('scrollY', 360)
		tabsEl.querySelector<HTMLElement>('.tab[data-id="github"]')?.click()
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 240 })
		hn.dataset.topId = 'hn-new-first'
		tabsEl.querySelector<HTMLElement>('.tab[data-id="hn"]')?.click()
		expect(scrollTo).toHaveBeenLastCalledWith({ behavior: 'instant', top: 0 })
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
		expect(deckEl.querySelector('.empty h2')?.textContent).toBe('No sources enabled')
		deckEl.querySelector<HTMLButtonElement>('.empty button')?.click()
		expect(onManage).toHaveBeenCalledWith()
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
		await new Promise((resolve) => setTimeout(resolve, 0))
		expect(currentTabId(tabsEl)).toBe('github')
	})

	it('focuses the next column when the current source is disabled', () => {
		const { deck, tabsEl } = makeDeck()
		deck.sync(['hn', 'github', 'devto'])
		tabsEl.querySelector<HTMLElement>('.tab[data-id="github"]')?.click()
		deck.sync(['hn', 'devto'])
		expect(currentTabId(tabsEl)).toBe('devto')
	})

	it('stays at the new last column when the disabled source was last', () => {
		const { deck, tabsEl } = makeDeck()
		deck.sync(['hn', 'github', 'devto'])
		tabsEl.querySelector<HTMLElement>('.tab[data-id="devto"]')?.click()
		deck.sync(['hn', 'github'])
		expect(currentTabId(tabsEl)).toBe('github')
	})

	it('skips disabled neighbors when falling back to the left', () => {
		const { deck, tabsEl } = makeDeck()
		deck.sync(['hn', 'github', 'devto'])
		tabsEl.querySelector<HTMLElement>('.tab[data-id="devto"]')?.click()
		deck.sync(['hn'])
		expect(currentTabId(tabsEl)).toBe('hn')
	})

	it('propagates setNewTab to every column', () => {
		const { deck, deckEl } = makeDeck()
		deck.sync(['hn', 'github'])
		deck.setNewTab(true)
		expect(deckEl.querySelector<HTMLElement>('#source-hn')?.dataset.newTab).toBe('true')
		expect(deckEl.querySelector<HTMLElement>('#source-github')?.dataset.newTab).toBe('true')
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
		host.append(title)
		title.click()
		expect(isRead('https://title.example/')).toBe(true)
		expect(temperature('hn', 'all')).toBe(1)
		const comments = document.createElement('a')
		comments.className = 'comments'
		comments.href = 'https://comments.example/'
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

describe('tab badge pop', () => {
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
