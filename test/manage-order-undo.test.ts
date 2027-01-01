import { requiredElement } from './required.ts'
import './manage-setup.ts'
import { expect, it, vi } from 'vitest'
import { setGeneratedAt } from '../src/availability.ts'
import { getSettings, updateSettings } from '../src/settings.ts'
import { recordRead } from '../src/temperature.ts'
import { openManageDialog } from '../src/ui/settings/dialog.ts'
import { row, setChecked, sheet } from './manage-controls.ts'

const ids = (): string[] => getSettings().sources.map((source) => source.id)
const undo = (): HTMLButtonElement => requiredElement<HTMLButtonElement>('.order-undo', sheet())
const status = (): HTMLElement => requiredElement<HTMLElement>('.order-status', sheet())
const sort = (): void => requiredElement<HTMLButtonElement>('.temp-sort', sheet()).click()
const check = (id: string): HTMLInputElement => requiredElement<HTMLInputElement>('.check', row(id))
const move = (id: string, key: string): void => {
	requiredElement<HTMLElement>('.handle', row(id)).dispatchEvent(
		new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
	)
}

it('restores order while keeping later enabled flags, selection, and preferences', () => {
	recordRead('github')
	let selected = 'hn'
	const onEnable = vi.fn((id: string) => {
		selected = id
	})
	openManageDialog(undefined, onEnable)
	expect(undo().hidden).toBe(true)
	sort()
	expect(ids()).toEqual(['github', 'hn'])
	expect(status().textContent).toBe('Sorted by temperature.')
	setChecked(check('github'), true)
	setChecked(check('hn'), false)
	updateSettings({ theme: 'dark', newTab: true })
	undo().click()
	expect(getSettings().sources).toEqual([
		{ id: 'hn', enabled: false },
		{ id: 'github', enabled: true },
	])
	expect(selected).toBe('github')
	expect(onEnable.mock.calls).toEqual([['github']])
	expect(getSettings().theme).toBe('dark')
	expect(getSettings().newTab).toBe(true)
	expect(status().textContent).toBe('The sources are back in their previous order.')
	expect(undo().hidden).toBe(true)
	expect(document.activeElement).toBe(status())
	expect(status().closest('[aria-hidden="true"]')).toBeNull()
})

it('remembers the last manual move and announces the restored order', () => {
	updateSettings({
		sources: [
			{ id: 'hn', enabled: true },
			{ id: 'github', enabled: true },
			{ id: 'devto', enabled: true },
		],
	})
	openManageDialog()
	move('hn', 'ArrowDown')
	expect(ids()).toEqual(['github', 'hn', 'devto'])
	move('hn', 'ArrowDown')
	expect(ids()).toEqual(['github', 'devto', 'hn'])
	expect(status().textContent).toBe('TheNews saved the new order.')
	undo().click()
	expect(ids()).toEqual(['github', 'hn', 'devto'])
	expect(status().getAttribute('role')).toBe('status')
	expect(status().getAttribute('aria-atomic')).toBe('true')
	expect(undo().hidden).toBe(true)
})

it('keeps Undo beside Sort and returns focus there when the status is scrolled away', () => {
	recordRead('github')
	openManageDialog()
	sort()
	const body = requiredElement<HTMLElement>('.sheet-body', sheet())
	const toolbar = requiredElement<HTMLElement>('.src-search-wrap', body)
	body.scrollTop = 600
	toolbar.getBoundingClientRect = () => new DOMRect(0, 0, 320, 56)
	expect(undo().parentElement).toBe(toolbar)
	expect(undo().getAttribute('aria-label')).toBe('Restore the previous source order')
	expect(undo().title).toBe('Undo')
	expect(undo().hidden).toBe(false)
	undo().click()
	expect(undo().hidden).toBe(true)
	expect(ids()).toEqual(['hn', 'github'])
	expect(body.scrollTop).toBe(600)
	expect(document.activeElement).toBe(toolbar.querySelector('.source-sort'))
})

it('undoes a shuffle and preserves a later bulk enable', () => {
	updateSettings({
		sources: [
			{ id: 'hn', enabled: true },
			{ id: 'github', enabled: true },
			{ id: 'devto', enabled: false },
		],
	})
	const random = vi.spyOn(Math, 'random').mockReturnValue(0)
	const onEnable = vi.fn()
	openManageDialog(undefined, onEnable)
	requiredElement<HTMLButtonElement>('.bulk-shuffle', sheet()).click()
	random.mockRestore()
	expect(ids()).toEqual(['github', 'hn', 'devto'])
	expect(status().textContent).toBe('TheNews shuffled the enabled sources.')
	requiredElement<HTMLButtonElement>('.bulk-toggle', sheet()).click()
	undo().click()
	expect(ids()).toEqual(['hn', 'github', 'devto'])
	expect(getSettings().sources.every((source) => source.enabled)).toBe(true)
	expect(onEnable).not.toHaveBeenCalled()
})

it('does not make or replace history for an unchanged order', () => {
	openManageDialog()
	sort()
	expect(status().textContent).toBe('Already sorted by temperature.')
	expect(undo().hidden).toBe(true)
	recordRead('github')
	sort()
	expect(ids()).toEqual(['github', 'hn'])
	sort()
	expect(status().textContent).toBe('Already sorted by temperature.')
	expect(undo().hidden).toBe(false)
	undo().click()
	expect(ids()).toEqual(['hn', 'github'])
})

it('retains unavailable entries and their latest enabled flags through availability changes', () => {
	setGeneratedAt('lobsters', undefined)
	updateSettings({
		sources: [
			{ id: 'hn', enabled: true },
			{ id: 'lobsters', enabled: true },
			{ id: 'github', enabled: false },
		],
	})
	recordRead('github')
	openManageDialog()
	sort()
	expect(ids()).toEqual(['github', 'lobsters', 'hn'])
	setGeneratedAt('lobsters', Date.now())
	setChecked(check('lobsters'), false)
	setGeneratedAt('lobsters', undefined)
	undo().click()
	expect(getSettings().sources).toEqual([
		{ id: 'hn', enabled: true },
		{ id: 'lobsters', enabled: false },
		{ id: 'github', enabled: false },
	])
	expect(sheet().querySelector('.src[data-id="lobsters"]')).toBeNull()
})

it('keeps new entries in place and does not restore removed entries', () => {
	updateSettings({
		sources: [
			{ id: 'hn', enabled: true },
			{ id: 'devto', enabled: false },
			{ id: 'github', enabled: true },
		],
	})
	recordRead('github')
	openManageDialog()
	sort()
	updateSettings({
		sources: [
			{ id: 'github', enabled: false },
			{ id: 'new-source', enabled: true },
			{ id: 'devto', enabled: true },
		],
	})
	undo().click()
	expect(getSettings().sources).toEqual([
		{ id: 'devto', enabled: true },
		{ id: 'new-source', enabled: true },
		{ id: 'github', enabled: false },
	])
})

it('keeps the active source search when undoing an order change', () => {
	recordRead('github')
	openManageDialog()
	sort()
	const search = requiredElement<HTMLInputElement>('.src-search', sheet())
	search.value = 'github'
	search.dispatchEvent(new Event('input'))
	undo().click()
	expect(ids()).toEqual(['hn', 'github'])
	expect(search.value).toBe('github')
	expect(row('hn').hidden).toBe(true)
	expect(row('github').hidden).toBe(false)
	expect(requiredElement<HTMLButtonElement>('.handle', row('github')).disabled).toBe(true)
})

it('keeps Undo until used or the dialog is reopened', () => {
	vi.useFakeTimers()
	recordRead('github')
	openManageDialog()
	sort()
	vi.advanceTimersByTime(600_000)
	expect(undo().hidden).toBe(false)
	sheet().close()
	openManageDialog()
	expect(undo().hidden).toBe(true)
	expect(status().textContent).toBe('TheNews saves each change.')
})
