import { expect, it, vi } from 'vitest'
import type { SwipeSettings } from '../src/ui/gestures.ts'
import { feed } from './swipe-fixture.ts'

it('commits once on release, clears the hint and blocks tap-through for up to 400 ms', () => {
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

it('allows keyboard activation and the next tap immediately after a swipe', () => {
	const { pointer, click, onAction } = feed({ left: 'read' })
	pointer('pointerdown')
	pointer('pointermove', -80)
	pointer('pointerup')
	expect(click(0)).toBe(true)
	pointer('pointerdown', 0, { isPrimary: false })
	expect(click()).toBe(false)
	pointer('pointerdown')
	pointer('pointerup')
	expect(click()).toBe(true)
	expect(onAction).toHaveBeenCalledOnce()
})

it('leaves clicks alone when a swipe is cancelled', () => {
	const { pointer, click, onAction } = feed({ left: 'read' })
	pointer('pointerdown')
	pointer('pointermove', -80)
	pointer('pointercancel')
	expect(click()).toBe(true)
	expect(onAction).not.toHaveBeenCalled()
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
	pointer('pointercancel', 0, { pointerId: 8 })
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

it('abandons a swipe if the next primary press lands outside an article', () => {
	const { root, pointer, onAction, hint } = feed({ left: 'read' })
	pointer('pointerdown')
	pointer('pointermove', -80)
	expect(hint()).toBe('read')
	root.dispatchEvent(
		new PointerEvent('pointerdown', { isPrimary: true, pointerId: 8, pointerType: 'mouse' })
	)
	pointer('pointerup')
	expect(hint()).toBeUndefined()
	expect(onAction).not.toHaveBeenCalled()
	expect(root.dataset.settling).toBeUndefined()
})
