import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const SPLASH_MS = 400
const LOGO_LEAD_MS = 20
const SPLASH_LEAD_MS = 10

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
	it('stays online 400ms even when the first source settles immediately', async () => {
		const { hideSplash } = await import('../src/ui/splash')
		hideSplash()
		vi.advanceTimersByTime(SPLASH_MS - LOGO_LEAD_MS - 1)
		expect(splash.classList.contains('is-logo-done')).toBe(false)
		vi.advanceTimersByTime(1)
		expect(splash.classList.contains('is-logo-done')).toBe(true)
		expect(splash.classList.contains('is-done')).toBe(false)
		vi.advanceTimersByTime(LOGO_LEAD_MS - SPLASH_LEAD_MS)
		expect(splash.classList.contains('is-done')).toBe(true)
	})

	it('waits for the first source when it settles after the 400ms floor', async () => {
		const { hideSplash } = await import('../src/ui/splash')
		vi.advanceTimersByTime(SPLASH_MS + 100)
		expect(splash.classList.contains('is-done')).toBe(false)
		hideSplash()
		vi.advanceTimersByTime(0)
		expect(splash.classList.contains('is-logo-done')).toBe(true)
		expect(splash.classList.contains('is-done')).toBe(true)
	})

	it('ignores a second finish call', async () => {
		const { hideSplash } = await import('../src/ui/splash')
		hideSplash()
		vi.advanceTimersByTime(SPLASH_MS)
		splash.classList.remove('is-done')
		hideSplash()
		vi.advanceTimersByTime(SPLASH_MS)
		expect(splash.classList.contains('is-done')).toBe(false)
	})

	it('coverUpdate brings the splash back for the reload', async () => {
		const { coverUpdate, hideSplash } = await import('../src/ui/splash')
		hideSplash()
		vi.advanceTimersByTime(SPLASH_MS)
		expect(splash.classList.contains('is-done')).toBe(true)
		coverUpdate()
		expect(splash.classList.contains('is-done')).toBe(false)
		expect(splash.classList.contains('is-logo-done')).toBe(false)
	})
})
