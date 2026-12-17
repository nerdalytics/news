import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PULL_COMMIT_PX, PULL_MAX_PX, PULL_RESISTANCE } from '../src/ui/gestures.ts'
import { SPIN_MS, TICK_MS } from '../src/ui/motion.ts'
import { enablePullToRefresh } from '../src/ui/pull.ts'

const PULL_DEG_PER_PX = 4

function touch(type: string, y: number, target: HTMLElement, cancelable = false): void {
	const event = new Event(type, { bubbles: true, cancelable })
	Object.assign(event, { touches: [{ clientX: 0, clientY: y }] })
	target.dispatchEvent(event)
}

function indicator(): HTMLElement {
	return document.querySelector<HTMLElement>('.pull')!
}

let root: HTMLElement
let column: HTMLElement
let onRefresh: ReturnType<typeof vi.fn<(column: HTMLElement) => Promise<void>>>
let animate: ReturnType<typeof vi.fn>

beforeEach(() => {
	vi.stubGlobal(
		'matchMedia',
		vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
	)
	animate = vi.fn(() => ({ cancel: vi.fn() }))
	Element.prototype.animate = animate as unknown as typeof Element.prototype.animate
	root = document.createElement('main')
	column = document.createElement('section')
	column.className = 'column'
	root.append(column)
	document.body.append(root)
	onRefresh = vi.fn(async (_column: HTMLElement) => {})
	enablePullToRefresh({ root, onRefresh })
})

afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
	Reflect.deleteProperty(Element.prototype, 'animate')
	document.body.replaceChildren()
})

describe('pull to refresh motion', () => {
	it('releases an upward gesture even if the finger then moves down', () => {
		touch('touchstart', 100, column)
		touch('touchmove', 60, column, true)
		touch('touchmove', 500, column, true)
		touch('touchend', 500, column)
		expect(indicator().classList.contains('is-pulling')).toBe(false)
		expect(onRefresh).not.toHaveBeenCalled()
		expect(animate).not.toHaveBeenCalled()
	})

	it('stops the spinner after a failed refresh and accepts the next pull', async () => {
		vi.useFakeTimers()
		let finish!: () => void
		const retry = new Promise<void>((resolve) => {
			finish = resolve
		})
		onRefresh.mockRejectedValueOnce(new Error('offline')).mockReturnValueOnce(retry)
		const cancel = vi.fn()
		const retryCancel = vi.fn()
		animate.mockReturnValueOnce({ cancel }).mockReturnValueOnce({ cancel: retryCancel })
		function pull() {
			touch('touchstart', 0, column)
			touch('touchmove', 300, column, true)
			touch('touchend', 300, column)
		}
		pull()
		await Promise.resolve()
		expect(cancel).toHaveBeenCalledOnce()
		expect(indicator().classList.contains('is-refreshing')).toBe(false)
		expect(indicator().style.getPropertyValue('--pull')).toBe('0px')
		pull()
		expect(onRefresh).toHaveBeenCalledTimes(2)
		await vi.advanceTimersByTimeAsync(TICK_MS)
		expect(retryCancel).not.toHaveBeenCalled()
		expect(cancel).toHaveBeenCalledOnce()
		finish()
		await vi.advanceTimersByTimeAsync(TICK_MS)
		expect(retryCancel).toHaveBeenCalledOnce()
	})

	it('tracks the pull with a clockwise rotation fixed to the surface', () => {
		touch('touchstart', 0, column)
		touch('touchmove', 200, column, true)
		const distance = Math.min(200 * PULL_RESISTANCE, PULL_MAX_PX)
		expect(indicator().style.getPropertyValue('--pull')).toBe(`${distance}px`)
		expect(indicator().style.rotate).toBe(`${distance * PULL_DEG_PER_PX}deg`)
		expect(indicator().classList.contains('is-pulling')).toBe(true)
	})

	it('spins once counter clockwise and settles when the pull is too short', () => {
		touch('touchstart', 0, column)
		touch('touchmove', 100, column, true)
		const from = 100 * PULL_RESISTANCE * PULL_DEG_PER_PX
		touch('touchend', 100, column)
		expect(onRefresh).not.toHaveBeenCalled()
		expect(indicator().style.getPropertyValue('--pull')).toBe('0px')
		expect(animate).toHaveBeenCalledWith([{ rotate: `${from}deg` }, { rotate: '-360deg' }], {
			duration: SPIN_MS,
			iterations: 1,
		})
	})

	it('keeps spinning counter clockwise while the refresh runs', async () => {
		touch('touchstart', 0, column)
		touch('touchmove', 300, column, true)
		const from = PULL_MAX_PX * PULL_DEG_PER_PX
		touch('touchend', 300, column)
		expect(onRefresh).toHaveBeenCalledWith(column)
		expect(animate).toHaveBeenCalledWith(
			[{ rotate: `${from}deg` }, { rotate: `${from - 360}deg` }],
			{ duration: SPIN_MS, iterations: Infinity }
		)
		await vi.waitFor(() => expect(indicator().classList.contains('is-refreshing')).toBe(false))
		expect(indicator().style.getPropertyValue('--pull')).toBe('0px')
	})

	it('does not spin when reduced motion is preferred', () => {
		vi.stubGlobal(
			'matchMedia',
			vi.fn(() => ({ matches: true, addEventListener() {}, removeEventListener() {} }))
		)
		touch('touchstart', 0, column)
		touch('touchmove', 100, column, true)
		touch('touchend', 100, column)
		expect(animate).not.toHaveBeenCalled()
	})
})

describe('pull commit threshold', () => {
	it('commits only at or beyond the commit distance', () => {
		touch('touchstart', 0, column)
		touch('touchmove', (PULL_COMMIT_PX - 1) / PULL_RESISTANCE, column, true)
		touch('touchend', 0, column)
		expect(onRefresh).not.toHaveBeenCalled()
	})
})
