import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { replaceCookie } from '../src/cookies.ts'
import { getSettings } from '../src/settings.ts'
import { requiredElement } from './required.ts'

beforeEach(() => {
	localStorage.clear()
	replaceCookie('thenews_sources', null)
	HTMLDialogElement.prototype.showModal = function () {
		this.setAttribute('open', '')
	}
	HTMLDialogElement.prototype.close = function () {
		this.removeAttribute('open')
		this.dispatchEvent(new Event('close'))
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
	const dialog = requiredElement('.onboarding')
	expect(dialog.querySelectorAll('.check:checked')).toHaveLength(2)
	expect(dialog.querySelector<HTMLButtonElement>('.primary-btn')?.disabled).toBe(false)
	expect(document.cookie).toBe(before)
})

it('only enables matches and keeps a hidden welcome pick when starting to read', async () => {
	const { showOnboarding } = await import('../src/ui/onboarding.ts')
	const settings = await import('../src/settings.ts')
	showOnboarding(['hn'])
	const dialog = requiredElement('.onboarding')
	requiredElement<HTMLButtonElement>('.language-options [value=fr]', dialog).click()
	const bulk = requiredElement<HTMLButtonElement>('.bulk-toggle', dialog)
	const start = requiredElement<HTMLButtonElement>('.primary-btn', dialog)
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
	const start = requiredElement<HTMLButtonElement>('.onboarding .primary-btn')
	expect(start.disabled).toBe(true)
	setGeneratedAt('lobsters', Date.now())
	expect(start.disabled).toBe(false)
	start.click()
	const enabled = settings.getSettings().sources.filter((source) => source.enabled)
	expect(enabled.map((source) => source.id)).toEqual(['lobsters'])
})

function dragHackerNews() {
	const list = document.querySelector('.src-list')
	const handle = list?.querySelector<HTMLElement>('[data-id="hn"] .handle')
	if (!list || !handle) throw new Error('Missing source list or Hacker News handle')
	for (const row of list.querySelectorAll<HTMLElement>('.src')) {
		row.getAnimations = () => []
		row.getBoundingClientRect = () => {
			const index = Array.from(list.querySelectorAll('.src')).indexOf(row)
			return new DOMRect(0, index * 100, 300, 100)
		}
	}
	list.setPointerCapture = vi.fn()
	return (type: string, y: number) => {
		handle.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: 10, clientY: y }))
	}
}

it.each(['pointerup', 'pointercancel'])(
	'applies a late hosted pick on %s and keeps only confirmed moves',
	async (ending) => {
		const { showOnboarding } = await import('../src/ui/onboarding.ts')
		const { setGeneratedAt } = await import('../src/availability.ts')
		const { enabledIds } = await import('../src/settings.ts')
		showOnboarding(['hn', 'github', 'lobsters'])
		const pointer = dragHackerNews()
		pointer('pointerdown', 50)
		pointer('pointermove', 55)
		setGeneratedAt('lobsters', Date.now())
		expect(document.querySelector('.is-sorting')).toBeTruthy()
		expect(document.querySelector('[data-id="lobsters"]')).toBeNull()
		pointer('pointermove', 150)
		pointer(ending, 150)
		expect(document.querySelector<HTMLInputElement>('[data-id="lobsters"] .check')?.checked).toBe(
			true
		)
		document.querySelector<HTMLButtonElement>('.primary-btn')?.click()
		expect(enabledIds()).toEqual(
			ending === 'pointerup' ? ['github', 'hn', 'lobsters'] : ['hn', 'github', 'lobsters']
		)
	}
)

it('keeps a picked source when its feed becomes unavailable before confirmation', async () => {
	const { showOnboarding } = await import('../src/ui/onboarding.ts')
	const { setGeneratedAt } = await import('../src/availability.ts')
	const { enabledIds } = await import('../src/settings.ts')
	showOnboarding(['hn', 'lobsters'])
	setGeneratedAt('lobsters', Date.now())
	setGeneratedAt('lobsters', undefined)
	document.querySelector<HTMLButtonElement>('.primary-btn')?.click()
	expect(enabledIds()).toEqual(['hn', 'lobsters'])
})

it('stops refreshing a closed source picker', async () => {
	const { showOnboarding } = await import('../src/ui/onboarding.ts')
	const { setGeneratedAt } = await import('../src/availability.ts')
	showOnboarding(['hn'])
	const dialog = document.querySelector('.onboarding')
	dialog?.querySelector<HTMLButtonElement>('.primary-btn')?.click()
	expect(dialog?.isConnected).toBe(false)
	setGeneratedAt('lobsters', Date.now())
	expect(dialog?.querySelector('[data-id="lobsters"]')).toBeNull()
})

it('confirms sources in their displayed group order without requiring a drag', async () => {
	const { showOnboarding } = await import('../src/ui/onboarding.ts')
	const { enabledIds } = await import('../src/settings.ts')
	showOnboarding(['tnw', 'mastodon'])
	const shown = Array.from(
		document.querySelectorAll('.check:checked'),
		(check) => check.closest<HTMLElement>('.src')?.dataset.id
	)
	document.querySelector<HTMLButtonElement>('.primary-btn')?.click()
	expect(enabledIds()).toEqual(shown)
})
