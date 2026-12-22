import { afterEach, expect, it, vi } from 'vitest'
import type { SwipeAction, SwipeSettings } from '../src/ui/gestures.ts'
import { enableSwipe } from '../src/ui/swipe.ts'

afterEach(() => {
	vi.useRealTimers()
	vi.restoreAllMocks()
	document.body.replaceChildren()
})

function feed(
	settings: SwipeSettings,
	applies: (row: HTMLElement, action: SwipeAction) => boolean = () => true
) {
	vi.useFakeTimers()
	const root = document.createElement('main')
	const column = document.createElement('section')
	column.className = 'column'
	column.style.padding = '0px 12px'
	const row = document.createElement('article')
	row.className = 'item'
	row.dataset.url = 'https://example.org'
	const link = document.createElement('a')
	row.append(link)
	column.append(row)
	root.append(column)
	document.body.append(root)
	const capture = vi.fn()
	row.setPointerCapture = capture
	const onAction = vi.fn()
	enableSwipe({ root, settings: () => settings, applies, label: (_, action) => action, onAction })
	const pointer = (type: string, dx = 0, options: PointerEventInit = {}) =>
		link.dispatchEvent(
			new PointerEvent(type, {
				bubbles: true,
				isPrimary: true,
				pointerId: 7,
				clientX: 250 + dx,
				clientY: 100,
				...options,
			})
		)
	const click = () =>
		link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
	const hint = () => root.querySelector('.swipe-hint.is-visible')?.textContent
	return { root, row, link, pointer, click, capture, onAction, hint }
}

it('commits once on release, clears the hint and blocks tap-through for 400 ms', () => {
	const { root, row, link, pointer, click, capture, onAction, hint } = feed({
		left: 'read',
		leftLong: 'hide',
	})
	const follow = vi.fn()
	link.addEventListener('click', follow)
	expect(root.style.getPropertyValue('--swipe-max')).toBe('208px')
	pointer('pointerdown')
	pointer('pointermove', -64)
	expect(capture).toHaveBeenCalledExactlyOnceWith(7)
	expect(root.dataset.swipeMode).toBe('row')
	expect(root.style.getPropertyValue('--swipe-at')).toBe('')
	expect(root.querySelector('.swipe-hint.is-visible')?.getAttribute('aria-hidden')).toBe('true')
	expect(row.dataset.swiping).toBe('')
	expect(hint()).toBe('read')
	pointer('pointermove', -160)
	expect(hint()).toBe('hide')
	expect(onAction).not.toHaveBeenCalled()
	pointer('pointerup')
	pointer('pointerup')
	expect(onAction).toHaveBeenCalledExactlyOnceWith(row, 'hide')
	expect(hint()).toBeUndefined()
	expect(root.dataset.settling).toBe('')
	expect(root.style.getPropertyValue('--dx')).toBe('0px')
	expect(click()).toBe(false)
	vi.advanceTimersByTime(200)
	expect(root.dataset.settling).toBeUndefined()
	expect(root.dataset.swipeMode).toBeUndefined()
	expect(root.querySelector('.swipe-hint')).toBeNull()
	expect(row.hasAttribute('data-swiping')).toBe(false)
	vi.advanceTimersByTime(199)
	expect(click()).toBe(false)
	expect(follow).not.toHaveBeenCalled()
	vi.advanceTimersByTime(1)
	expect(click()).toBe(true)
	expect(follow).toHaveBeenCalledOnce()
})

it('tracks direction changes and ignores release by a different pointer', () => {
	const { root, row, pointer, onAction, hint } = feed({ left: 'next', right: 'previous' })
	pointer('pointerdown')
	pointer('pointermove', -80)
	expect(root.dataset.swipeMode).toBe('source-left')
	expect(hint()).toBe('next')
	pointer('pointermove', 80)
	expect(root.dataset.swipeMode).toBe('source-right')
	expect(hint()).toBe('previous')
	pointer('pointerup', 0, { pointerId: 8 })
	expect(onAction).not.toHaveBeenCalled()
	pointer('pointerup')
	expect(onAction).toHaveBeenCalledExactlyOnceWith(row, 'previous')
	pointer('pointerdown')
	pointer('pointermove', -80)
	pointer('pointerup')
	expect(onAction).toHaveBeenLastCalledWith(row, 'next')
	expect(onAction).toHaveBeenCalledTimes(2)
	vi.advanceTimersByTime(200)
	expect(root.style.getPropertyValue('--swipe-rejoin')).toBe('')
})

it('ignores vertical drags, secondary pointers and clicks without a swipe', () => {
	const { pointer, click, capture, onAction } = feed({ right: 'favorite' })
	for (const options of [{ isPrimary: false }, { button: 2 }]) {
		pointer('pointerdown', 0, options)
		pointer('pointermove', 90)
		pointer('pointerup')
	}
	pointer('pointerdown')
	pointer('pointermove', 90, { pointerId: 8 })
	pointer('pointermove', 90, { clientY: 200 })
	pointer('pointerup')
	expect(click()).toBe(true)
	expect(capture).not.toHaveBeenCalled()
	expect(onAction).not.toHaveBeenCalled()
})

it('abandons cancelled swipes and rechecks applicability on release', () => {
	let allowed = true
	const { pointer, hint, onAction } = feed({ left: 'comments' }, () => allowed)
	pointer('pointerdown')
	pointer('pointermove', -100)
	expect(hint()).toBe('comments')
	pointer('pointercancel')
	pointer('pointerup')
	pointer('pointerdown')
	pointer('pointermove', -100)
	allowed = false
	pointer('pointerup')
	expect(onAction).not.toHaveBeenCalled()
})

it('leaves native dragging enabled when gestures are off', () => {
	const settings: SwipeSettings = {}
	const { row, pointer, capture } = feed(settings)
	const drag = () => row.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }))
	pointer('pointerdown')
	pointer('pointermove', 100)
	expect(capture).not.toHaveBeenCalled()
	expect(drag()).toBe(true)
	settings.left = 'hide'
	expect(drag()).toBe(false)
})

it('positions hints inside the column and clears the action when the finger returns', () => {
	const { root, row, pointer, hint, onAction } = feed({ left: 'next', right: 'previous' })
	const column = root.querySelector<HTMLElement>('.column')!
	column.getBoundingClientRect = () => new DOMRect(10, 0, 360, 800)
	row.getBoundingClientRect = () => new DOMRect(25, 125, 320, 50)
	vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(800)
	vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(60)
	const position = () => root.querySelector<HTMLElement>('.is-visible')!.style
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
	const hint = root.querySelector<HTMLElement>('.swipe-hint.is-visible')!
	expect(hint.style.getPropertyValue('--hint-x')).toBe('285px')
	pointer('pointerup')
})

it('keeps the second gesture active when the previous settling period ends', () => {
	const { root, pointer, onAction, hint } = feed({ right: 'favorite' })
	pointer('pointerdown')
	pointer('pointermove', 100)
	pointer('pointercancel')
	vi.advanceTimersByTime(100)
	pointer('pointerdown')
	expect(root.dataset.settling).toBeUndefined()
	pointer('pointermove', 80)
	vi.advanceTimersByTime(100)
	expect(hint()).toBe('favorite')
	pointer('pointerup')
	expect(onAction).toHaveBeenCalledOnce()
})

it('does not start a gesture on a placeholder or leave a settling state after a stray cancel', () => {
	const { root, row, pointer, capture, onAction } = feed({ left: 'read' })
	delete row.dataset.url
	pointer('pointercancel')
	expect(root.dataset.settling).toBeUndefined()
	const errors: string[] = []
	const recordError = (event: ErrorEvent) => {
		errors.push(event.message)
		event.preventDefault()
	}
	window.addEventListener('error', recordError)
	try {
		pointer('pointerdown')
	} finally {
		window.removeEventListener('error', recordError)
	}
	expect(errors).toEqual([])
	pointer('pointermove', -120)
	pointer('pointerup')
	expect(capture).not.toHaveBeenCalled()
	expect(onAction).not.toHaveBeenCalled()
	expect(root.dataset.settling).toBeUndefined()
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

it('does not extend tap suppression when a late cancellation follows a release', () => {
	const { pointer, click, onAction } = feed({ left: 'read' })
	pointer('pointerdown')
	pointer('pointermove', -80)
	pointer('pointerup')
	vi.advanceTimersByTime(100)
	pointer('pointercancel')
	vi.advanceTimersByTime(300)
	pointer('pointerdown')
	pointer('pointerup')
	expect(onAction).toHaveBeenCalledOnce()
	expect(click()).toBe(true)
})

it('ignores mouse movement after release while a swipe settles', () => {
	const { pointer, hint, capture, root } = feed({ left: 'read' })
	const mouse = { pointerId: 1, pointerType: 'mouse' }
	pointer('pointerdown', 0, mouse)
	pointer('pointermove', -80, mouse)
	pointer('pointerup', -80, mouse)
	pointer('pointermove', -90, mouse)
	expect(hint()).toBeUndefined()
	expect(root.style.getPropertyValue('--dx')).toBe('0px')
	expect(capture).toHaveBeenCalledOnce()
})

it('moves the feed without rewriting the same swipe mode or rebuilding its hint', () => {
	const { pointer, root } = feed({ left: 'next' })
	pointer('pointerdown')
	pointer('pointermove', -80)
	const observer = new MutationObserver(() => {})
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
