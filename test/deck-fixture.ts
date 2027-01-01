import { afterEach, beforeEach, vi } from 'vitest'
import { updateSettings } from '../src/settings.ts'
import { DESC_MAX } from '../src/storage/settings-codecs.ts'
import { Deck } from '../src/ui/deck.ts'

vi.mock('../src/ui/column.ts', () => import('./deck-column.ts'))
const openInBrowser = vi.hoisted(() => vi.fn())
vi.mock('../src/ui/open.ts', () => ({ openInBrowser }))

export function makeDeck() {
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

export function row(dataset: { url?: string; site?: string }, commentsHref?: string): HTMLElement {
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

export function currentTabId(tabsEl: HTMLElement): string | undefined {
	return tabsEl.querySelector<HTMLElement>('[aria-current="true"]')?.dataset.id
}

export function visibleIds(deckEl: HTMLElement): string[] {
	return [...deckEl.querySelectorAll<HTMLElement>('[id^="source-"]:not([hidden])')].map((node) =>
		node.id.replace('source-', '')
	)
}

export function wideDeck() {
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
		vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
	)
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe = vi.fn()
			unobserve = vi.fn()
			disconnect = vi.fn()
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

export { openInBrowser }
