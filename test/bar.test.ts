import { afterEach, expect, it, vi } from 'vitest'
import { autoHideBar } from '../src/ui/bar.ts'

afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
})

it('keeps the bar accessible at the bottom, on keyboard focus and after a source jump', () => {
	vi.useFakeTimers()
	vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(innerHeight + 1000)
	const bar = document.createElement('header')
	const controls = autoHideBar(bar)
	function scroll(y: number) {
		vi.stubGlobal('scrollY', y)
		window.dispatchEvent(new Event('scroll'))
		vi.advanceTimersToNextFrame()
		return bar.classList.contains('is-hidden')
	}
	expect(scroll(65)).toBe(true)
	expect(scroll(60)).toBe(true)
	expect(scroll(57)).toBe(false)
	expect(scroll(100)).toBe(true)
	bar.dispatchEvent(new FocusEvent('focusin'))
	expect(bar.classList.contains('is-hidden')).toBe(false)
	expect(scroll(200)).toBe(true)
	expect(scroll(976)).toBe(false)
	expect(scroll(100)).toBe(false)
	expect(scroll(120)).toBe(true)
	controls.reset()
	expect(bar.classList.contains('is-hidden')).toBe(false)
})
