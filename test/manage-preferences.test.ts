import { requiredElement } from './required.ts'
import './manage-setup.ts'
import { describe, expect, it, vi } from 'vitest'
import { hiddenCount, hide } from '../src/hidden.ts'
import { checkHosted } from '../src/refresh-hosted-feeds.ts'
import { startFresh } from '../src/reset.ts'
import { getSettings, updateSettings } from '../src/settings.ts'
import { DESC_MAX } from '../src/storage/settings-codecs.ts'
import { SWIPE_ACTIONS } from '../src/ui/gestures.ts'
import { openManageDialog } from '../src/ui/settings/dialog.ts'
import { invokeClose } from './dialog-command.ts'
import { setChecked, sheet, swipeSelect, switchInput } from './manage-controls.ts'

const RESET_LABEL = 'Delete TheNews data'
const CONFIRM_LABEL = 'Confirm deletion'
const CONFIRM_WINDOW_MS = 5000

describe('openManageDialog', () => {
	it('builds the sheet with title, prefs and the listed source rows', () => {
		openManageDialog()
		expect(sheet().open).toBe(true)
		expect(sheet().querySelector('h2')?.textContent).toBe('Manage sources')
		expect(sheet().querySelector('legend')?.textContent).toBe('Appearance')
		const headings = Array.from(sheet().querySelectorAll('h3')).map((node) => node.textContent)
		expect(headings).toEqual(expect.arrayContaining(['Swipe gestures', 'Reading', RESET_LABEL]))
		expect(
			Array.from(sheet().querySelectorAll<HTMLElement>('.src')).map((node) => node.dataset.id)
		).toEqual(['hn', 'github'])
		expect(checkHosted).toHaveBeenCalled()
	})

	it('replaces a previous sheet on reopen', () => {
		openManageDialog()
		openManageDialog()
		expect(document.querySelectorAll('dialog.sheet')).toHaveLength(1)
	})

	it('closes the sheet from the Done button', () => {
		openManageDialog()
		invokeClose(requiredElement<HTMLButtonElement>('.done', sheet()))
		expect(sheet().open).toBe(false)
	})
})

it('reflects and persists the reading layout without changing the source order', () => {
	updateSettings({ layout: 'columns' })
	const sources = getSettings().sources
	openManageDialog()
	const select = swipeSelect('Reading layout')
	expect(select.value).toBe('columns')
	select.value = 'focus'
	select.dispatchEvent(new Event('change', { bubbles: true }))
	expect(getSettings().layout).toBe('focus')
	expect(getSettings().sources).toBe(sources)
})

it('reflects the stored theme and writes a change back', () => {
	updateSettings({ theme: 'dark' })
	openManageDialog()
	const radios = Array.from(sheet().querySelectorAll<HTMLInputElement>('input[name="theme"]'))
	expect(radios.map((radio) => radio.value)).toEqual(['auto', 'light', 'dark'])
	expect(radios.find((radio) => radio.value === 'dark')?.checked).toBe(true)
	const light = radios.find((radio) => radio.value === 'light')
	if (light) setChecked(light, true)
	expect(getSettings().theme).toBe('light')
	expect(document.cookie).toContain('thenews_theme=light')
})

it('reflects and updates the new-tab switch', () => {
	openManageDialog()
	const toggle = switchInput('Open links in a new tab')
	expect(toggle.checked).toBe(false)
	setChecked(toggle, true)
	expect(getSettings().newTab).toBe(true)
})

it('maps the description slider to Off, line counts and All lines', () => {
	openManageDialog()
	const slider = sheet().querySelector<HTMLInputElement>('input[type="range"]')
	const label = sheet().querySelector('.slider-value')
	if (!slider || !label) throw new Error('slider not rendered')
	expect(slider.max).toBe(String(DESC_MAX))
	expect(slider.value).toBe(String(DESC_MAX))
	expect(label.textContent).toBe('All lines')
	for (const [value, text] of [
		['0', 'Off'],
		['1', '1 line'],
		['2', '2 lines'],
	] as const) {
		slider.value = value
		slider.dispatchEvent(new Event('input', { bubbles: true }))
		expect(label.textContent).toBe(text)
		expect(slider.getAttribute('aria-valuetext')).toBe(text)
		expect(getSettings().descLines).toBe(Number(value))
	}
})

it('reflects and updates the status-row switch', () => {
	openManageDialog()
	const toggle = switchInput('Show article details')
	expect(toggle.checked).toBe(true)
	setChecked(toggle, false)
	expect(getSettings().showStatus).toBe(false)
})

it('reflects and updates the blocked-domain behaviour', () => {
	openManageDialog()
	const select = swipeSelect('Blocked domains')
	expect(Array.from(select.options).map((option) => option.value)).toEqual(['dim', 'hide'])
	expect(select.value).toBe('dim')
	select.value = 'hide'
	select.dispatchEvent(new Event('change', { bubbles: true }))
	expect(getSettings().blockedMode).toBe('hide')
	expect(document.cookie).toContain('thenews_blockedmode=hide')
})

describe('swipe selects', () => {
	it('offers No action plus every known action and reflects the stored assignment', () => {
		updateSettings({ swipe: { left: 'read' } })
		openManageDialog()
		const select = swipeSelect('Short swipe left')
		expect(Array.from(select.options).map((option) => option.value)).toEqual(['', ...SWIPE_ACTIONS])
		expect(select.value).toBe('read')
	})

	it('writes a chosen action and deletes the slot on No action', () => {
		openManageDialog()
		const select = swipeSelect('Short swipe left')
		select.value = 'hide'
		select.dispatchEvent(new Event('change', { bubbles: true }))
		expect(getSettings().swipe.left).toBe('hide')
		select.value = ''
		select.dispatchEvent(new Event('change', { bubbles: true }))
		expect(getSettings().swipe.left).toBeUndefined()
	})
})

const openStats = (): HTMLElement => {
	openManageDialog()
	const button = [...sheet().querySelectorAll<HTMLButtonElement>('button')].find(
		(node) => node.textContent === 'Reading statistics'
	)
	button?.click()
	return document.querySelector('.stats-sheet') as HTMLElement
}

it('replaces the hidden line with a statistics button in its own section', () => {
	openManageDialog()
	expect(sheet().querySelector('.hidden-entries')).toBeNull()
	const button = [...sheet().querySelectorAll('button')].find(
		(node) => node.textContent === 'Reading statistics'
	)
	expect(button?.closest('.pref-stats')).not.toBeNull()
	expect(button?.closest('.pref-swipe')).toBeNull()
})

it('shows the hidden count and restores on demand', () => {
	hide('https://a.example/')
	const stats = openStats()
	expect(stats.textContent).toContain('Hidden articles')
	const unhide = [...stats.querySelectorAll<HTMLButtonElement>('button')].find(
		(node) => node.textContent === 'Show all hidden articles'
	)
	unhide?.click()
	expect(hiddenCount()).toBe(0)
})

it('lists activity periods, groups and per-source heat', () => {
	const stats = openStats()
	expect(stats.textContent).toContain('Today')
	expect(stats.textContent).toContain('Total')
	expect(stats.textContent).toContain('Activity by group')
	expect(stats.querySelector('.stats-groups')).not.toBeNull()
	expect(stats.querySelector('.stats-sources')).not.toBeNull()
})

it('refreshes settings domain counts after returning from nested statistics', () => {
	updateSettings({ favorites: ['favorite.example'], blocked: ['blocked.example'] })
	const stats = openStats()
	requiredElement<HTMLDetailsElement>('.stats-library', stats).open = true
	for (const kind of ['favorites', 'blocked']) {
		requiredElement<HTMLButtonElement>(`.stats-manage-domains[data-kind="${kind}"]`, stats).click()
		const manager = requiredElement<HTMLDialogElement>('.domain-list-sheet')
		requiredElement<HTMLButtonElement>('.domain-list-remove', manager).click()
		invokeClose(requiredElement<HTMLButtonElement>('.done', manager))
	}
	invokeClose(requiredElement<HTMLButtonElement>('.done', stats))
	expect(sheet().querySelector('[data-kind="favorites"]')?.textContent).toBe('Favorite domains (0)')
	expect(sheet().querySelector('[data-kind="blocked"]')?.textContent).toBe('Blocked domains (0)')
})

describe('start fresh', () => {
	it('arms on the first tap and resets on the second', async () => {
		openManageDialog()
		const button = sheet().querySelector<HTMLButtonElement>('.warning-btn')
		if (!button) throw new Error('reset button not rendered')
		button.click()
		expect(button.textContent).toBe(CONFIRM_LABEL)
		button.click()
		await vi.waitFor(() => expect(startFresh).toHaveBeenCalledTimes(1))
	})

	it('disarms after the confirm window and needs a fresh first tap', () => {
		vi.useFakeTimers()
		openManageDialog()
		const button = sheet().querySelector<HTMLButtonElement>('.warning-btn')
		if (!button) throw new Error('reset button not rendered')
		button.click()
		expect(button.textContent).toBe(CONFIRM_LABEL)
		vi.advanceTimersByTime(CONFIRM_WINDOW_MS)
		expect(button.textContent).toBe(RESET_LABEL)
		button.click()
		expect(button.textContent).toBe(CONFIRM_LABEL)
		expect(startFresh).not.toHaveBeenCalled()
	})
})
