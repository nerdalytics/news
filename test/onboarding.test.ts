import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { replaceCookie } from '../src/cookies.ts'
import { getSettings } from '../src/settings.ts'

beforeEach(() => {
	localStorage.clear()
	replaceCookie('thenews_sources', null)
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
		const { showOnboarding } = await import('../src/ui/onboarding.ts')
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
		const { sourceById } = await import('../src/sources/index.ts')
		const offered = getSettings().sources.filter((setting) => {
			const source = sourceById(setting.id)
			return source !== undefined && !source.hosted
		})
		expect(offered.length).toBeGreaterThan(0)
		expect(offered.every((setting) => setting.enabled)).toBe(true)
	})
})

it('stages catalogue choices until the reader confirms and ignores unknown sources', async () => {
	const { showOnboarding } = await import('../src/ui/onboarding.ts')
	const before = document.cookie
	showOnboarding(['hn', 'fake-id', 'github'])
	const dialog = document.querySelector('.onboarding')!
	expect(dialog.querySelectorAll('.check:checked')).toHaveLength(2)
	expect(dialog.querySelector<HTMLButtonElement>('.primary-btn')?.disabled).toBe(false)
	expect(document.cookie).toBe(before)
})

it('only enables matches and keeps a hidden welcome pick when starting to read', async () => {
	const { showOnboarding } = await import('../src/ui/onboarding.ts')
	const settings = await import('../src/settings.ts')
	showOnboarding(['hn'])
	const dialog = document.querySelector('.onboarding')!
	dialog.querySelector<HTMLButtonElement>('.language-options [value=fr]')!.click()
	const bulk = dialog.querySelector<HTMLButtonElement>('.bulk-toggle')!
	const start = dialog.querySelector<HTMLButtonElement>('.primary-btn')!
	expect(bulk.textContent).toBe('Enable matches')
	bulk.click()
	expect(bulk.textContent).toBe('Disable matches')
	bulk.click()
	expect(start.disabled).toBe(false)
	bulk.click()
	start.click()
	const enabled = settings
		.getSettings()
		.sources.filter((s) => s.enabled)
		.map((s) => s.id)
	const { SOURCES } = await import('../src/sources/index.ts')
	expect(enabled.sort((a, b) => a.localeCompare(b))).toEqual(
		['hn', ...SOURCES.filter((s) => s.language === 'fr' && !s.hosted).map((s) => s.id)].sort(
			(a, b) => a.localeCompare(b)
		)
	)
})

it('enables a pending hosted pick when its feed arrives during onboarding', async () => {
	const { showOnboarding } = await import('../src/ui/onboarding.ts')
	const { setGeneratedAt } = await import('../src/availability.ts')
	const settings = await import('../src/settings.ts')
	showOnboarding(['lobsters'])
	const start = document.querySelector<HTMLButtonElement>('.onboarding .primary-btn')!
	expect(start.disabled).toBe(true)
	setGeneratedAt('lobsters', Date.now())
	expect(start.disabled).toBe(false)
	start.click()
	const enabled = settings.getSettings().sources.filter((source) => source.enabled)
	expect(enabled.map((source) => source.id)).toEqual(['lobsters'])
})
