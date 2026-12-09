import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TICK_MS } from '../src/ui/motion'

const MIN_LOGO_MS = 300

let splash: HTMLElement

beforeEach(() => {
	vi.useFakeTimers()
	splash = document.createElement('div')
	splash.id = 'splash'
	document.body.append(splash)
})

afterEach(() => {
	vi.useRealTimers()
	vi.resetModules()
	document.body.replaceChildren()
})

describe('splash', () => {
	it('keeps the logo for at least 300ms, then fades the splash one tick later', async () => {
		const { hideSplash } = await import('../src/ui/splash')
		hideSplash()
		vi.advanceTimersByTime(MIN_LOGO_MS - 1)
		expect(splash.classList.contains('is-logo-done')).toBe(false)
		vi.advanceTimersByTime(1)
		expect(splash.classList.contains('is-logo-done')).toBe(true)
		expect(splash.classList.contains('is-done')).toBe(false)
		vi.advanceTimersByTime(TICK_MS)
		expect(splash.classList.contains('is-done')).toBe(true)
	})

	it('fades without waiting when success comes after the minimum', async () => {
		const { hideSplash } = await import('../src/ui/splash')
		vi.advanceTimersByTime(MIN_LOGO_MS + 1)
		hideSplash()
		vi.advanceTimersByTime(0)
		expect(splash.classList.contains('is-logo-done')).toBe(true)
		vi.advanceTimersByTime(TICK_MS)
		expect(splash.classList.contains('is-done')).toBe(true)
	})

	it('ignores a second finish call', async () => {
		const { hideSplash } = await import('../src/ui/splash')
		hideSplash()
		vi.advanceTimersByTime(MIN_LOGO_MS + TICK_MS)
		splash.classList.remove('is-done')
		hideSplash()
		vi.advanceTimersByTime(MIN_LOGO_MS + TICK_MS)
		expect(splash.classList.contains('is-done')).toBe(false)
	})

	it('coverUpdate brings the splash back for the reload', async () => {
		const { coverUpdate, hideSplash } = await import('../src/ui/splash')
		hideSplash()
		vi.advanceTimersByTime(MIN_LOGO_MS + TICK_MS)
		expect(splash.classList.contains('is-done')).toBe(true)
		coverUpdate()
		expect(splash.classList.contains('is-done')).toBe(false)
		expect(splash.classList.contains('is-logo-done')).toBe(false)
	})
})
