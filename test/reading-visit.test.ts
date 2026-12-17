import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ReadingVisit } from '../src/ui/reading-visit.ts'

const read = vi.fn()
let visit: ReadingVisit

beforeEach(() => {
	vi.useFakeTimers()
	read.mockClear()
	visit = new ReadingVisit(read)
	visit.select('hn')
	visit.visible('hn', true)
})

afterEach(() => {
	visit.dispose()
	vi.useRealTimers()
})

it.each(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '])(
	'counts a scroll after %j at exactly five seconds and only once per visit',
	(key) => {
		window.dispatchEvent(new KeyboardEvent('keydown', { key }))
		vi.advanceTimersByTime(999)
		visit.scroll()
		vi.advanceTimersByTime(4000)
		expect(read).not.toHaveBeenCalled()
		vi.advanceTimersByTime(1)
		expect(read).toHaveBeenCalledExactlyOnceWith('hn')
		visit.visible('hn', false)
		visit.visible('hn', true)
		vi.advanceTimersByTime(15_000)
		expect(read).toHaveBeenCalledOnce()
	}
)

it('ignores horizontal wheels, unrelated keys and stale touch intent', () => {
	window.dispatchEvent(new Event('touchmove'))
	vi.advanceTimersByTime(1000)
	visit.scroll()
	window.dispatchEvent(new WheelEvent('wheel', { deltaX: 20 }))
	visit.scroll()
	window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
	visit.scroll()
	vi.advanceTimersByTime(13_999)
	expect(read).not.toHaveBeenCalled()
	vi.advanceTimersByTime(1)
	expect(read).toHaveBeenCalledExactlyOnceWith('hn')
})

it('preserves scroll intent across repeated visibility notifications for the same source', () => {
	window.dispatchEvent(new Event('touchmove'))
	visit.select('hn')
	visit.visible('hn', true)
	visit.visible('github', true)
	visit.scroll()
	vi.advanceTimersByTime(5000)
	expect(read).toHaveBeenCalledExactlyOnceWith('hn')
})

it('pauses when articles leave view and ignores scrolling while paused', () => {
	vi.advanceTimersByTime(3000)
	visit.visible('hn', false)
	window.dispatchEvent(new WheelEvent('wheel', { deltaY: 1 }))
	visit.scroll()
	vi.advanceTimersByTime(20_000)
	visit.visible('hn', true)
	vi.advanceTimersByTime(11_999)
	expect(read).not.toHaveBeenCalled()
	vi.advanceTimersByTime(1)
	expect(read).toHaveBeenCalledExactlyOnceWith('hn')
})

it('starts the full interval for a new source even if the previous source was scrolled', () => {
	window.dispatchEvent(new WheelEvent('wheel', { deltaY: -1 }))
	visit.scroll()
	vi.advanceTimersByTime(4900)
	visit.visible('github', true)
	visit.select('github')
	vi.advanceTimersByTime(14_999)
	expect(read).not.toHaveBeenCalled()
	vi.advanceTimersByTime(1)
	expect(read).toHaveBeenCalledExactlyOnceWith('github')
})

it('cancels the timer and stops observing the page after disposal', async () => {
	const dialog = document.createElement('dialog')
	document.body.append(dialog)
	visit.dispose()
	vi.advanceTimersByTime(15_000)
	expect(read).not.toHaveBeenCalled()
	dialog.open = true
	await Promise.resolve()
	dialog.open = false
	await Promise.resolve()
	dialog.remove()
	vi.advanceTimersByTime(15_000)
	expect(read).not.toHaveBeenCalled()
	document.dispatchEvent(new Event('visibilitychange'))
	vi.advanceTimersByTime(20_000)
	expect(read).not.toHaveBeenCalled()
})

it('stops tracking both visits when disposed after switching sources', () => {
	vi.advanceTimersByTime(1000)
	visit.visible('github', true)
	visit.select('github')
	visit.dispose()
	vi.advanceTimersByTime(30_000)
	expect(read).not.toHaveBeenCalled()
})
