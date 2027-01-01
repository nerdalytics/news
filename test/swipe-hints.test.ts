import { expect, it, vi } from 'vitest'
import type { SwipeSettings } from '../src/ui/gestures.ts'
import { requiredElement } from './required.ts'
import { feed } from './swipe-fixture.ts'

it('positions hints inside the column and clears the action when the finger returns', () => {
	const { root, row, pointer, hint, onAction } = feed({ left: 'next', right: 'previous' })
	const column = requiredElement<HTMLElement>('.column', root)
	column.getBoundingClientRect = () => new DOMRect(10, 0, 360, 800)
	row.getBoundingClientRect = () => new DOMRect(25, 125, 320, 50)
	vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(800)
	vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(60)
	const position = () => requiredElement<HTMLElement>('.is-visible', root).style
	pointer('pointerdown')
	pointer('pointermove', -80)
	expect(position().getPropertyValue('--hint-x')).toBe('298px')
	expect(position().getPropertyValue('--hint-y')).toBe('-250px')
	expect(root.style.getPropertyValue('--dx')).toBe('-80px')
	expect(root.style.getPropertyValue('--swipe-at')).toBe('64px')
	expect(Number(root.style.getPropertyValue('--swipe-rejoin'))).toBeCloseTo(208 / (208 - 64))
	pointer('pointermove', 80)
	expect(position().getPropertyValue('--hint-x')).toBe('22px')
	pointer('pointermove', 0)
	expect(hint()).toBeUndefined()
	expect(root.dataset.swipeMode).toBeUndefined()
	pointer('pointerup')
	expect(onAction).not.toHaveBeenCalled()
	vi.advanceTimersByTime(200)
	for (const property of ['--dx', '--swipe-at', '--swipe-rejoin']) {
		expect(root.style.getPropertyValue(property)).toBe('')
	}
})

it('positions a row action at the article edge, ignoring column and row padding', () => {
	const { root, row, pointer } = feed({ left: 'read' })
	row.style.padding = '0px 10px'
	row.getBoundingClientRect = () => new DOMRect(25, 125, 320, 50)
	vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(60)
	pointer('pointerdown')
	pointer('pointermove', -80)
	const hint = requiredElement<HTMLElement>('.swipe-hint.is-visible', root)
	expect(hint.style.getPropertyValue('--hint-x')).toBe('285px')
	pointer('pointerup')
})

it('does not draw a hint when the article has lost its column', () => {
	const { root, row, pointer, hint } = feed({ left: 'read' })
	root.append(row)
	pointer('pointerdown')
	pointer('pointermove', -90)
	expect(hint()).toBeUndefined()
	expect(root.dataset.swipeMode).toBeUndefined()
	pointer('pointercancel')
})

it.each([
	[-80, 'next', '-208px'],
	[80, 'previous', '208px'],
	[-80, 'hide', undefined],
] as const)('settles a %i px %s gesture from the correct edge', (dx, action, edge) => {
	const { root, pointer } = feed({ [dx < 0 ? 'left' : 'right']: action })
	const frames: string[] = []
	vi.spyOn(root, 'offsetWidth', 'get').mockImplementation(() => {
		frames.push(root.style.getPropertyValue('--dx'))
		return 360
	})
	pointer('pointerdown')
	pointer('pointermove', dx)
	pointer('pointerup')
	expect(frames).toEqual(edge ? [edge] : [])
	expect(root.style.getPropertyValue('--dx')).toBe('0px')
})

it('moves the feed without rewriting the same swipe mode or rebuilding its hint', () => {
	const { pointer, root } = feed({ left: 'next' })
	pointer('pointerdown')
	pointer('pointermove', -80)
	const observer = new MutationObserver(() => undefined)
	observer.observe(root, { subtree: true, attributeFilter: ['data-swipe-mode'], childList: true })
	pointer('pointermove', -90)
	const changes = observer.takeRecords()
	observer.disconnect()
	expect(root.style.getPropertyValue('--dx')).toBe('-90px')
	expect(changes).toHaveLength(0)
})

it.each([
	[-1, 'browser', 'favorite'],
	[1, 'hide', 'block'],
] as const)(
	'shows the configured long action in direction %i even when unavailable',
	(direction, short, long) => {
		const settings: SwipeSettings = {
			left: 'browser',
			right: 'hide',
			leftLong: 'favorite',
			rightLong: 'block',
		}
		let available = false
		const { root, row, pointer, hint, onAction } = feed(
			settings,
			(_, action) => action !== long || available
		)
		pointer('pointerdown')
		pointer('pointermove', direction * 159)
		expect(hint()).toBe(short)
		pointer('pointermove', direction * 160)
		expect(hint()).toBe(long)
		const unavailable = () => root.querySelector('.swipe-hint.is-visible.is-unavailable')
		expect(unavailable()).not.toBeNull()
		pointer('pointermove', direction * 100)
		expect(hint()).toBe(short)
		expect(unavailable()).toBeNull()
		pointer('pointermove', direction * 160)
		pointer('pointerup', direction * 160)
		expect(onAction).not.toHaveBeenCalled()
		available = true
		pointer('pointerdown')
		pointer('pointermove', direction * 208)
		expect(hint()).toBe(long)
		expect(unavailable()).toBeNull()
		pointer('pointerup', direction * 208)
		expect(onAction).toHaveBeenCalledExactlyOnceWith(row, long)
	}
)

it('does not execute a short action when the long action becomes unavailable at release', () => {
	let allowed = true
	const { pointer, hint, onAction } = feed(
		{ right: 'hide', rightLong: 'comments' },
		(_, action) => action !== 'comments' || allowed
	)
	pointer('pointerdown')
	pointer('pointermove', 190)
	expect(hint()).toBe('comments')
	allowed = false
	pointer('pointerup', 190)
	expect(onAction).not.toHaveBeenCalled()
})

it('keeps a disabled source gesture visible without committing or settling into navigation', () => {
	const { root, pointer, hint, onAction } = feed({ leftLong: 'next' }, () => false)
	const settle = vi.spyOn(root, 'offsetWidth', 'get')
	pointer('pointerdown')
	pointer('pointermove', -190)
	expect(hint()).toBe('next')
	expect(root.querySelector('.is-unavailable.is-visible')).not.toBeNull()
	pointer('pointerup', -190)
	expect(onAction).not.toHaveBeenCalled()
	expect(settle).not.toHaveBeenCalled()
})
