import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getSettings } from '../src/settings'

beforeEach(() => {
	localStorage.clear()
	HTMLDialogElement.prototype.showModal = function () {
		this.setAttribute('open', '')
	}
	HTMLDialogElement.prototype.close = function () {
		this.removeAttribute('open')
	}
	vi.stubGlobal(
		'fetch',
		vi.fn(() => Promise.reject(new Error('offline')))
	)
})

afterEach(() => {
	vi.unstubAllGlobals()
	document.body.replaceChildren()
	vi.resetModules()
})

describe('onboarding', () => {
	it('offers an enable-all button that switches every offered source on', async () => {
		const { showOnboarding } = await import('../src/ui/onboarding')
		showOnboarding()
		const bulk = document.querySelector<HTMLButtonElement>('.onboarding .bulk-toggle')
		expect(bulk?.textContent).toBe('Enable all')
		bulk?.click()
		const checks = [...document.querySelectorAll<HTMLInputElement>('.onboarding .check')]
		expect(checks.length).toBeGreaterThan(0)
		expect(checks.every((check) => check.checked)).toBe(true)
		expect(bulk?.textContent).toBe('Disable all')
		const start = document.querySelector<HTMLButtonElement>('.onboarding .primary-btn')
		expect(start?.disabled).toBe(false)
		start?.click()
		const { sourceById } = await import('../src/sources/index')
		const offered = getSettings().sources.filter((setting) => {
			const source = sourceById(setting.id)
			return source !== undefined && !source.hosted
		})
		expect(offered.length).toBeGreaterThan(0)
		expect(offered.every((setting) => setting.enabled)).toBe(true)
	})
})
