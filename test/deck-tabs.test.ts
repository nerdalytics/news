import { describe, expect, it, vi } from 'vitest'
import { currentTabId, makeDeck, visibleIds } from './deck-fixture.ts'
import { requiredElement } from './required.ts'

it('keeps source tab nodes and keyboard focus across a same-order preference update', () => {
	const { deck, tabsEl } = makeDeck()
	deck.sync(['hn', 'github'])
	const tab = requiredElement<HTMLAnchorElement>('.tab[data-id="github"]', tabsEl)
	tab.focus()
	deck.sync(['hn', 'github'])
	deck.restyle()
	expect(tabsEl.querySelector('.tab[data-id="github"]')).toBe(tab)
	expect(document.activeElement).toBe(tab)
})

it('filters unknown ids, renders columns and tabs in order', () => {
	const { deck, deckEl, tabsEl } = makeDeck()
	deck.sync(['hn', 'zzz', 'github'])
	expect(Array.from(deckEl.children).map((node) => node.id)).toEqual(['source-hn', 'source-github'])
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

describe('source unseen indicator', () => {
	it('updates the dot without replacing a tab or clearing it on selection', () => {
		const { deck, deckEl, tabsEl } = makeDeck()
		deck.sync(['hn', 'github'])
		const column = requiredElement<HTMLElement>('#source-github', deckEl)
		const tab = requiredElement<HTMLAnchorElement>('.tab[data-id="github"]', tabsEl)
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

describe('source indicator', () => {
	it.each([true, false])(
		'returns to the top when reselecting a tab with reduced motion %s',
		(reduced) => {
			vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
			const { deck, tabsEl } = makeDeck()
			deck.sync(['hn', 'github'])
			vi.mocked(window.scrollTo).mockClear()
			requiredElement<HTMLElement>('[aria-current=true]', tabsEl).click()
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
		const tab = requiredElement<HTMLElement>('[data-id=github]', tabsEl)
		Object.defineProperty(tabsEl, 'clientWidth', { value: 320 })
		Object.defineProperty(tab, 'offsetLeft', { value: 310 })
		Object.defineProperty(tab, 'offsetWidth', { value: 50 })
		tabsEl.scrollTo = vi.fn()
		deck.select('github')
		expect(tabsEl.scrollTo).toHaveBeenCalledExactlyOnceWith({ left: 52 })
	})

	it.each([false, true])(
		'retargets taps and jumps on keyboard activation, reduced motion %s',
		(reduced) => {
			vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
			const { deck, tabsEl } = makeDeck()
			deck.sync(['hn', 'github', 'devto'])
			const center = () => tabsEl.style.getPropertyValue('--indicator-x')
			for (const [i, tab] of tabsEl.querySelectorAll<HTMLElement>('.tab').entries()) {
				Object.defineProperty(tab, 'offsetLeft', { value: i * 72 })
				Object.defineProperty(tab, 'offsetWidth', { value: 68 })
				if (!i) continue
				tab.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
				expect(center()).toBe(`${i * 72 + 34}px`)
				expect(tabsEl.classList.contains('slide-indicator')).toBe(!reduced)
			}
			requiredElement<HTMLElement>('[data-id=hn]', tabsEl).click()
			expect(center()).toBe('34px')
			expect(tabsEl.classList.contains('slide-indicator')).toBe(false)
		}
	)
})
