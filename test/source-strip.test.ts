import { expect, it, vi } from 'vitest'
import { currentTabId, makeDeck } from './deck-fixture.ts'
import { required, requiredElement } from './required.ts'

it('reveals the selected link after narrowing without changing the visit or fighting manual scrolling', () => {
	const observed = new Map<Element, () => void>()
	vi.stubGlobal(
		'ResizeObserver',
		class {
			constructor(private readonly callback: () => void) {}
			observe(target: Element) {
				observed.set(target, this.callback)
			}
		}
	)
	const frames: FrameRequestCallback[] = []
	vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => frames.push(fn))
	const { deck, tabsEl, onJump } = makeDeck()
	deck.sync(['hn', 'github', 'devto'])
	const tab = requiredElement<HTMLElement>('[data-id=devto]', tabsEl)
	Object.defineProperty(tab, 'offsetLeft', { value: 658 })
	Object.defineProperty(tab, 'offsetWidth', { value: 68 })
	let width = 828
	Object.defineProperty(tabsEl, 'clientWidth', { get: () => width })
	deck.select('devto')
	frames.length = 0
	onJump.mockClear()
	tabsEl.scrollTo = vi.fn()
	tabsEl.dispatchEvent(new Event('scroll'))
	expect(tabsEl.scrollTo).not.toHaveBeenCalled()
	width = 374
	const resize = required(observed.get(tabsEl))
	resize()
	required(frames.shift())(0)
	expect(tabsEl.scrollTo).toHaveBeenCalledExactlyOnceWith({ left: 364 })
	expect(currentTabId(tabsEl)).toBe('devto')
	expect(onJump).not.toHaveBeenCalled()
	expect(tabsEl.classList.contains('slide-indicator')).toBe(false)
	deck.sync([])
	resize()
	for (const frame of frames) frame(16)
	expect(tabsEl.style.getPropertyValue('--indicator-x')).toBe('')
})
