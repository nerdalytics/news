import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PULL_COMMIT_PX, PULL_MAX_PX, PULL_RESISTANCE } from '../src/ui/gestures.ts'
import { enablePullToRefresh } from '../src/ui/pull.ts'
import { requiredElement } from './required.ts'

function touch(type: string, y: number, target: HTMLElement, cancelable = false): void {
	const event = new Event(type, { bubbles: true, cancelable })
	Object.assign(event, { touches: [{ clientX: 0, clientY: y }] })
	target.dispatchEvent(event)
}

function indicator(): HTMLElement {
	return requiredElement<HTMLElement>('.pull')
}

let root: HTMLElement
let column: HTMLElement
let onRefresh: ReturnType<typeof vi.fn<(column: HTMLElement) => Promise<void>>>

beforeEach(() => {
	root = document.createElement('main')
	column = document.createElement('section')
	column.className = 'column'
	root.append(column)
	document.body.append(root)
	onRefresh = vi.fn(async (_column: HTMLElement) => undefined)
	enablePullToRefresh({ root, onRefresh })
})

afterEach(() => {
	document.body.replaceChildren()
})

it('releases an upward gesture even if the finger then moves down', () => {
	touch('touchstart', 100, column)
	touch('touchmove', 60, column, true)
	touch('touchmove', 500, column, true)
	touch('touchend', 500, column)
	expect(indicator().classList.contains('is-pulling')).toBe(false)
	expect(onRefresh).not.toHaveBeenCalled()
})

it('stops the spinner after a failed refresh and accepts the next pull', async () => {
	let finish!: () => void
	const retry = new Promise<void>((resolve) => {
		finish = resolve
	})
	onRefresh.mockRejectedValueOnce(new Error('offline')).mockReturnValueOnce(retry)
	function pull() {
		touch('touchstart', 0, column)
		touch('touchmove', 300, column, true)
		touch('touchend', 300, column)
	}
	pull()
	await Promise.resolve()
	expect(indicator().classList.contains('is-refreshing')).toBe(false)
	expect(indicator().style.getPropertyValue('--pull')).toBe('0')
	pull()
	expect(onRefresh).toHaveBeenCalledTimes(2)
	expect(indicator().classList.contains('is-refreshing')).toBe(true)
	finish()
	await retry
	expect(indicator().classList.contains('is-refreshing')).toBe(false)
})

it('tracks the pull distance on the surface', () => {
	touch('touchstart', 0, column)
	touch('touchmove', 200, column, true)
	const distance = Math.min(200 * PULL_RESISTANCE, PULL_MAX_PX)
	expect(indicator().style.getPropertyValue('--pull')).toBe(String(distance))
	expect(indicator().classList.contains('is-pulling')).toBe(true)
})

it('resets the indicator when the pull is too short', () => {
	touch('touchstart', 0, column)
	touch('touchmove', 100, column, true)
	touch('touchend', 100, column)
	expect(onRefresh).not.toHaveBeenCalled()
	expect(indicator().style.getPropertyValue('--pull')).toBe('0')
	expect(indicator().classList.contains('is-pulling')).toBe(false)
})

it('cancels a ready pull without refreshing and accepts the next pull', () => {
	touch('touchstart', 0, column)
	touch('touchmove', 300, column, true)
	expect(indicator().classList.contains('is-ready')).toBe(true)
	touch('touchcancel', 300, column)
	touch('touchend', 300, column)
	expect(onRefresh).not.toHaveBeenCalled()
	expect(indicator().className).toBe('pull')
	expect(indicator().style.getPropertyValue('--pull')).toBe('0')
	touch('touchstart', 0, column)
	touch('touchmove', 300, column, true)
	touch('touchend', 300, column)
	expect(onRefresh).toHaveBeenCalledExactlyOnceWith(column)
})

it('stays in the refreshing state while the refresh runs', async () => {
	touch('touchstart', 0, column)
	touch('touchmove', 300, column, true)
	touch('touchend', 300, column)
	expect(onRefresh).toHaveBeenCalledWith(column)
	expect(indicator().classList.contains('is-refreshing')).toBe(true)
	expect(indicator().classList.contains('is-pulling')).toBe(false)
	await vi.waitFor(() => expect(indicator().classList.contains('is-refreshing')).toBe(false))
	expect(indicator().style.getPropertyValue('--pull')).toBe('0')
})

it('withdraws readiness when the user pulls back below the threshold', () => {
	touch('touchstart', 0, column)
	touch('touchmove', 300, column, true)
	expect(indicator().classList.contains('is-ready')).toBe(true)
	touch('touchmove', 40, column, true)
	expect(indicator().classList.contains('is-ready')).toBe(false)
	touch('touchend', 40, column)
	expect(onRefresh).not.toHaveBeenCalled()
})

it('commits only at or beyond the commit distance', () => {
	touch('touchstart', 0, column)
	touch('touchmove', (PULL_COMMIT_PX - 1) / PULL_RESISTANCE, column, true)
	touch('touchend', 0, column)
	expect(onRefresh).not.toHaveBeenCalled()
})
