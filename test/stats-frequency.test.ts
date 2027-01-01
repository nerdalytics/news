import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { reading } from '../src/reading/source-history.ts'
import { enabledIds, getSettings, updateSettings } from '../src/settings.ts'
import { recordClick, recordScroll } from '../src/stats.ts'
import { openStatsDialog } from '../src/ui/stats-dialog.ts'
import { invokeClose } from './dialog-command.ts'
import { required, requiredElement } from './required.ts'
import { DAY, dialog, NOW } from './stats-fixture.ts'

beforeEach(() => {
	reading.reset()
	updateSettings({
		sources: ['hn', 'github', 'devto', 'mastodon', 'wired', 'upwind'].map((id) => ({
			id,
			enabled: id !== 'upwind',
		})),
	})
	reading.sync(enabledIds())
})
afterEach(() => reading.reset())
const summary = () => requiredElement<HTMLElement>('.frequency', dialog())
const openReview = () => {
	requiredElement<HTMLButtonElement>('.secondary-btn', summary()).click()
	return requiredElement<HTMLDialogElement>('.frequency-sheet')
}
const activeWindow = () => {
	vi.setSystemTime(NOW + DAY * 30)
	for (const id of ['hn', 'github', 'devto', 'wired']) reading.publication(id, Date.now())
	reading.read('hn')
	openStatsDialog()
}
it('does not convert lifetime clicks or scroll distance into days or offer early cleanup', () => {
	recordClick('hn', NOW - DAY * 60)
	recordScroll('github', 99999, NOW - DAY * 60)
	for (let i = 0; i < 10; i++) {
		vi.setSystemTime(NOW + DAY * i)
		reading.read('devto')
		if (i < 3) reading.read('hn')
	}
	reading.read('github')
	reading.read('github')
	openStatsDialog()
	expect(summary().textContent).toContain('You read 3 of 5')
	expect(summary().textContent).toContain('Jan 10, 2027')
	expect([...summary().querySelectorAll('dd')].map((e) => e.textContent)).toEqual([
		'1',
		'1',
		'1',
		'2',
	])
	expect(summary().querySelector('button')).toBeNull()
	const list = requiredElement<HTMLDetailsElement>('.frequency-list', summary())
	expect(list.querySelector('li')).toBeNull()
	list.open = true
	list.dispatchEvent(new Event('toggle'))
	expect(list.querySelector('strong')?.textContent).toBe('DEV')
	expect(list.querySelectorAll('li')).toHaveLength(5)
})
it('keeps quiet, unavailable and read sources out of review, preserves order and filters on undo', () => {
	const initial = getSettings().sources
	const filters = getSettings().blocklists
	activeWindow()
	const sheet = openReview()
	const checks = [...sheet.querySelectorAll<HTMLInputElement>('input:checked')]
	expect(checks.map((check) => check.value)).toEqual(['github', 'devto'])
	const submit = requiredElement<HTMLButtonElement>('.primary-btn', sheet)
	for (const check of checks) check.click()
	expect(submit.disabled).toBe(true)
	required(checks[0]).click()
	expect(submit.textContent?.replaceAll('\u00a0', ' ')).toContain('Disable selected · 1')
	submit.click()
	expect(enabledIds()).toEqual(['hn', 'devto', 'mastodon', 'wired'])
	expect(getSettings().blocklists).toBe(filters)
	expect(summary().textContent).toContain('You read 1 of 4')
	requiredElement<HTMLButtonElement>('.frequency-feedback button', summary()).click()
	expect(getSettings().sources).toEqual(initial)
	expect(summary().textContent?.replaceAll('\u00a0', ' ')).toContain('Unused sources · 2')
})
it('keeps every source enabled if all suggestions were read while review was open', () => {
	activeWindow()
	const before = enabledIds()
	const review = openReview()
	reading.read('github')
	reading.read('devto')
	requiredElement<HTMLButtonElement>('.primary-btn', review).click()
	expect(enabledIds()).toEqual(before)
	expect(summary().textContent).toContain('You read 3 of 5')
	expect(summary().querySelector('button')).toBeNull()
	expect(document.activeElement).toBe(summary().querySelector('h3'))
})
it('allows cancellation and checks the selection again before disabling', () => {
	activeWindow()
	const before = enabledIds()
	invokeClose(requiredElement<HTMLButtonElement>('.done', openReview()))
	expect(enabledIds()).toEqual(before)
	const review = openReview()
	reading.read('devto')
	requiredElement<HTMLButtonElement>('.primary-btn', review).click()
	expect(enabledIds()).toEqual(['hn', 'devto', 'mastodon', 'wired'])
})
