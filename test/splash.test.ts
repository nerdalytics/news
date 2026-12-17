import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const SPLASH_MS = 844
const LOGO_LEAD_MS = 22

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
	it('stays online 844ms even when the first source settles immediately', async () => {
		const { hideSplash } = await import('../src/ui/splash.ts')
		hideSplash()
		vi.advanceTimersByTime(SPLASH_MS - LOGO_LEAD_MS - 1)
		expect(splash.classList.contains('is-leaving')).toBe(false)
		vi.advanceTimersByTime(1)
		expect(splash.classList.contains('is-leaving')).toBe(true)
	})

	it('waits for the first source when it settles after the 844ms floor', async () => {
		const { hideSplash } = await import('../src/ui/splash.ts')
		vi.advanceTimersByTime(SPLASH_MS + 100)
		expect(splash.classList.contains('is-leaving')).toBe(false)
		hideSplash()
		vi.advanceTimersByTime(0)
		expect(splash.classList.contains('is-leaving')).toBe(true)
	})

	it('ignores a second finish call', async () => {
		const { hideSplash } = await import('../src/ui/splash.ts')
		hideSplash()
		vi.advanceTimersByTime(SPLASH_MS)
		splash.classList.remove('is-leaving')
		hideSplash()
		vi.advanceTimersByTime(SPLASH_MS)
		expect(splash.classList.contains('is-leaving')).toBe(false)
	})

	it('coverUpdate brings the splash back for the reload', async () => {
		const { coverUpdate, hideSplash } = await import('../src/ui/splash.ts')
		hideSplash()
		vi.advanceTimersByTime(SPLASH_MS)
		expect(splash.classList.contains('is-leaving')).toBe(true)
		coverUpdate()
		expect(splash.classList.contains('is-leaving')).toBe(false)
	})
})
