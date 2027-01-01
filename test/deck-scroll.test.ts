import { expect, it, vi } from 'vitest'
import { makeDeck } from './deck-fixture.ts'
import { requiredElement } from './required.ts'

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
	const hn = requiredElement<HTMLElement>('#source-hn', result.deckEl)
	const github = requiredElement<HTMLElement>('#source-github', result.deckEl)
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
