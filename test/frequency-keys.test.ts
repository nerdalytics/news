import { afterEach, expect, it, vi } from 'vitest'
import { REPORT_DAYS, reading } from '../src/reading/source-history.ts'
import { enabledIds, getSettings, updateSettings } from '../src/settings.ts'
import { openStatsDialog } from '../src/ui/stats-dialog.ts'
import { invokeClose } from './dialog-command.ts'
import { required, requiredElement } from './required.ts'
import { DAY, dialog, NOW } from './stats-fixture.ts'

const unused = ['hn', 'github', 'devto', 'lemmy', 'mastodon']

afterEach(() => {
	document.querySelector<HTMLDialogElement>('.frequency-sheet[open]')?.close()
	reading.reset()
})

function review() {
	reading.reset()
	const sources = [...unused, 'stackoverflow', 'upwind'].map((id) => ({
		id,
		enabled: id !== 'upwind',
	}))
	updateSettings({ sources })
	reading.sync(enabledIds())
	vi.setSystemTime(NOW + DAY * REPORT_DAYS)
	for (const id of enabledIds()) reading.publication(id, Date.now())
	reading.read('stackoverflow')
	openStatsDialog()
	requiredElement<HTMLButtonElement>('.frequency .secondary-btn', dialog()).click()
	const sheet = requiredElement<HTMLDialogElement>('.frequency-sheet')
	const submit = requiredElement<HTMLButtonElement>('.primary-btn', sheet)
	const checks = [...sheet.querySelectorAll<HTMLInputElement>('.frequency-row .check')]
	const box = (index: number) => required(checks[index])
	const selected = () => checks.filter((check) => check.checked).map((check) => check.value)
	return { box, selected, sheet, submit, sources }
}

function press(key: string, shiftKey = false) {
	const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, shiftKey })
	required(document.activeElement).dispatchEvent(event)
	return event.defaultPrevented
}

function shiftClick(target: Element) {
	target.dispatchEvent(
		new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true, detail: 1 })
	)
}

it('moves focus with plain arrows, stops at both ends and leaves Space to the checkbox', () => {
	const { box, selected, sheet, sources } = review()
	box(0).focus()
	press('ArrowUp')
	expect(document.activeElement).toBe(box(0))
	expect(press('ArrowDown')).toBe(true)
	expect(document.activeElement).toBe(box(1))
	expect(press('ArrowUp')).toBe(true)
	expect(document.activeElement).toBe(box(0))
	box(4).focus()
	press('ArrowDown')
	expect(document.activeElement).toBe(box(4))
	expect(selected()).toEqual(unused)
	expect(press(' ')).toBe(false)
	box(4).click()
	expect(selected()).toEqual(unused.slice(0, 4))
	invokeClose(requiredElement<HTMLButtonElement>('.done', sheet))
	expect(getSettings().sources).toBe(sources)
})

it('extends from an unchecked anchor and restores a mixed selection when reversing', () => {
	const { box, selected, submit, sources } = review()
	box(3).click()
	box(1).click()
	box(1).focus()
	expect(press('ArrowDown', true)).toBe(true)
	expect(document.activeElement).toBe(box(2))
	expect(selected()).toEqual(['hn', 'mastodon'])
	press('ArrowDown', true)
	press('ArrowDown', true)
	expect(document.activeElement).toBe(box(4))
	expect(selected()).toEqual(['hn'])
	press('ArrowUp', true)
	expect(selected()).toEqual(['hn', 'mastodon'])
	press('ArrowUp', true)
	expect(selected()).toEqual(['hn', 'mastodon'])
	press('ArrowUp', true)
	expect(selected()).toEqual(['hn', 'devto', 'mastodon'])
	press('ArrowUp', true)
	expect(selected()).toEqual(['devto', 'mastodon'])
	expect(submit.textContent.replaceAll('\u00a0', ' ')).toContain('Disable selected · 2')
	expect(getSettings().sources).toBe(sources)
	submit.click()
	expect(enabledIds()).toEqual(['hn', 'github', 'lemmy', 'stackoverflow'])
	requiredElement<HTMLButtonElement>('.frequency-feedback button', dialog()).click()
	expect(getSettings().sources).toEqual(sources)
})

it('retains the range when Shift is pressed again before reversing direction', () => {
	const { box, selected } = review()
	box(0).click()
	box(0).focus()
	for (const key of ['ArrowDown', 'ArrowDown', 'ArrowUp']) {
		expect(press('Shift', true)).toBe(false)
		press(key, true)
	}
	expect(document.activeElement).toBe(box(1))
	expect(selected()).toEqual(unused.slice(2))
})

it('starts a new Shift range after a plain arrow and restores previously unchecked rows', () => {
	const { box, selected } = review()
	box(1).click()
	box(2).click()
	box(3).focus()
	press('ArrowUp', true)
	press('ArrowUp', true)
	expect(selected()).toEqual(unused)
	press('ArrowDown', true)
	expect(selected()).toEqual(['hn', 'devto', 'lemmy', 'mastodon'])
	press('ArrowUp')
	expect(document.activeElement).toBe(box(1))
	press('ArrowDown', true)
	expect(selected()).toEqual(['hn', 'lemmy', 'mastodon'])
	press('ArrowUp', true)
	expect(selected()).toEqual(['hn', 'devto', 'lemmy', 'mastodon'])
})

it('sets the inclusive Shift-click range from the last change using the new endpoint state', () => {
	const { box, selected, submit, sources } = review()
	box(0).click()
	shiftClick(box(3))
	expect(selected()).toEqual(['mastodon'])
	shiftClick(box(1))
	expect(selected()).toEqual(['github', 'devto', 'lemmy', 'mastodon'])
	shiftClick(required(box(4).closest('label')))
	expect(selected()).toEqual([])
	expect(submit.disabled).toBe(true)
	box(4).click()
	shiftClick(required(box(2).closest('label')))
	expect(selected()).toEqual(['devto', 'lemmy', 'mastodon'])
	expect(submit.disabled).toBe(false)
	expect(getSettings().sources).toBe(sources)
	submit.click()
	expect(enabledIds()).toEqual(['hn', 'github', 'stackoverflow'])
})

it('starts at the newly focused box after focus moves outside the current Shift range', () => {
	const { box, selected } = review()
	box(0).click()
	box(0).focus()
	press('ArrowDown', true)
	expect(selected()).toEqual(['devto', 'lemmy', 'mastodon'])
	box(4).focus()
	press('ArrowUp', true)
	expect(document.activeElement).toBe(box(3))
	expect(selected()).toEqual(['devto', 'lemmy', 'mastodon'])
})

it('uses native activation for the first Shift-click and reports only changed boxes', () => {
	const { box, sheet, selected, submit } = review()
	const guide = document.getElementById(sheet.getAttribute('aria-describedby') ?? '')
	expect(guide?.textContent).toContain('Shift')
	shiftClick(box(2))
	expect(selected()).toEqual(['hn', 'github', 'lemmy', 'mastodon'])
	const inputs: string[] = []
	const changes: string[] = []
	sheet.addEventListener('input', (event) => inputs.push((event.target as HTMLInputElement).value))
	sheet.addEventListener('change', (event) =>
		changes.push((event.target as HTMLInputElement).value)
	)
	shiftClick(box(4))
	expect(selected()).toEqual(['hn', 'github'])
	expect(inputs).toEqual(['lemmy', 'mastodon'])
	expect(changes).toEqual(['lemmy', 'mastodon'])
	box(0).checked = false
	box(1).checked = false
	window.dispatchEvent(new Event('pageshow'))
	expect(submit.disabled).toBe(true)
})
