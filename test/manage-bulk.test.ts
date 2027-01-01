import { requiredElement } from './required.ts'
import './manage-setup.ts'
import { expect, it, vi } from 'vitest'
import { getSettings, updateSettings } from '../src/settings.ts'
import { recordRead, temperature } from '../src/temperature.ts'
import { openManageDialog } from '../src/ui/settings/dialog.ts'
import { row, setChecked, sheet } from './manage-controls.ts'

it('shows a thermometer gauge on each source row', () => {
	openManageDialog()
	expect(row('hn').querySelector('.src-thermo .thermo')).not.toBeNull()
})

it('offers the seven temperature windows', () => {
	openManageDialog()
	const select = sheet().querySelector<HTMLSelectElement>('.temp-window')
	expect(select?.options.length).toBe(7)
	expect(select?.value).toBe('day')
})

it('sorts sources hottest first and persists the order', () => {
	recordRead('github')
	recordRead('github')
	recordRead('hn')
	openManageDialog()
	sheet().querySelector<HTMLButtonElement>('.temp-sort')?.click()
	expect(getSettings().sources.map((source) => source.id)).toEqual(['github', 'hn'])
	expect(
		Array.from(sheet().querySelectorAll<HTMLElement>('.src')).map((node) => node.dataset.id)
	).toEqual(['github', 'hn'])
})

it('re-renders gauges when the window changes', () => {
	recordRead('hn')
	openManageDialog()
	const select = sheet().querySelector<HTMLSelectElement>('.temp-window') as HTMLSelectElement
	select.value = 'all'
	select.dispatchEvent(new Event('change', { bubbles: true }))
	expect(row('hn').querySelector('.src-thermo .thermo')).not.toBeNull()
})

it('warms on enable and cools on disable', () => {
	openManageDialog()
	const check = row('hn').querySelector<HTMLInputElement>('.check') as HTMLInputElement
	setChecked(check, false)
	expect(temperature('hn', 'all')).toBe(0)
	setChecked(check, true)
	expect(temperature('hn', 'all')).toBe(1)
})

it('explains cooling separately from activity and keeps the explanation current', () => {
	openManageDialog()
	const select = requiredElement<HTMLSelectElement>('.temp-window', sheet())
	const hint = requiredElement<HTMLElement>('.temp-hint', sheet())
	expect(sheet().querySelector('.temp-label')?.textContent).toBe('Cooling time')
	expect(select.getAttribute('aria-describedby')).toBe(hint.id)
	expect(hint.textContent).toContain("Open a link or scroll to raise a source's temperature.")
	setChecked(requiredElement<HTMLInputElement>('.check', row('github')), true)
	expect(hint.textContent).toContain("Opening links and scrolling raise a source's temperature.")
	select.value = 'week'
	select.dispatchEvent(new Event('change', { bubbles: true }))
	expect(hint.textContent).toContain('Each action counts half as much after this interval.')
	select.value = 'all'
	select.dispatchEvent(new Event('change', { bubbles: true }))
	expect(select.selectedOptions[0]?.textContent).toBe('No cooling')
	expect(hint.textContent).toContain('Older actions count as much as recent ones.')
	expect(hint.textContent).not.toContain('half as much')
})

function bulkToggle(): HTMLButtonElement {
	return sheet().querySelector<HTMLButtonElement>('.bulk-toggle') as HTMLButtonElement
}

it('offers sorting and bulk actions without changing the source position', () => {
	openManageDialog()
	const tools = requiredElement<HTMLElement>('.source-tools', sheet())
	const body = requiredElement<HTMLElement>('.sheet-body', sheet())
	body.scrollTop = 320
	expect(tools.popover).toBe('auto')
	for (const action of tools.querySelectorAll('button')) {
		expect(action.popoverTargetElement).toBe(tools)
		expect(action.popoverTargetAction).toBe('hide')
	}
	bulkToggle().click()
	expect(body.scrollTop).toBe(320)
	expect(getSettings().sources.every((source) => source.enabled)).toBe(true)
})

it('enables all sources and warms only the newly enabled', () => {
	openManageDialog()
	bulkToggle().click()
	expect(
		getSettings()
			.sources.filter((source) => source.enabled)
			.map((source) => source.id)
	).toEqual(['hn', 'github'])
	expect(temperature('github', 'all')).toBe(1)
	expect(temperature('hn', 'all')).toBe(0)
})

it('disables all sources and cools them', () => {
	updateSettings({
		sources: [
			{ id: 'hn', enabled: true },
			{ id: 'github', enabled: true },
		],
	})
	openManageDialog()
	bulkToggle().click()
	expect(getSettings().sources.every((source) => !source.enabled)).toBe(true)
	expect(temperature('hn', 'all')).toBe(0)
	expect(temperature('github', 'all')).toBe(0)
})

it('labels the toggle by state', () => {
	openManageDialog()
	expect(bulkToggle().textContent).toBe('Enable all')
	bulkToggle().click()
	expect(bulkToggle().textContent).toBe('Disable all')
})

it('updates the bulk action and enabled count after individual source changes', () => {
	openManageDialog()
	expect(sheet().querySelector('.source-count')?.textContent).toBe('1 enabled · 2 available')
	setChecked(requiredElement<HTMLInputElement>('.check', row('github')), true)
	expect(bulkToggle().textContent).toBe('Disable all')
	expect(sheet().querySelector('.source-count')?.textContent).toBe('2 enabled · 2 available')
	setChecked(requiredElement<HTMLInputElement>('.check', row('hn')), false)
	expect(bulkToggle().textContent).toBe('Enable all')
	expect(sheet().querySelector('.source-count')?.textContent).toBe('1 enabled · 2 available')
})

it('shuffles enabled sources keeping the same set', () => {
	updateSettings({
		sources: [
			{ id: 'hn', enabled: true },
			{ id: 'github', enabled: true },
			{ id: 'devto', enabled: true },
		],
	})
	const random = vi.spyOn(Math, 'random').mockReturnValue(0)
	openManageDialog()
	sheet().querySelector<HTMLButtonElement>('.bulk-shuffle')?.click()
	random.mockRestore()
	const ids = getSettings().sources.map((source) => source.id)
	expect([...ids].sort((a, b) => a.localeCompare(b))).toEqual(['devto', 'github', 'hn'])
	expect(ids).not.toEqual(['hn', 'github', 'devto'])
})

it('leaves hidden sources in place when selecting, sorting and shuffling a language', () => {
	const original = [
		{ id: 'itconnect', enabled: false },
		{ id: 'hn', enabled: true },
		{ id: 'zataz', enabled: true },
		{ id: 'graffica', enabled: false },
	]
	updateSettings({ sources: original })
	recordRead('zataz')
	recordRead('zataz')
	const onEnable = vi.fn()
	openManageDialog(undefined, onEnable)
	const click = (selector: string) => requiredElement<HTMLButtonElement>(selector, sheet()).click()
	const ids = () => getSettings().sources.map((s) => s.id)
	click('.language-options [value=fr]')
	expect(row('hn').hidden).toBe(true)
	expect(getSettings().sources).toEqual(original)
	click('.bulk-toggle')
	expect(
		getSettings()
			.sources.filter((s) => s.enabled)
			.map((s) => s.id)
	).toEqual(['itconnect', 'hn', 'zataz'])
	expect(onEnable).not.toHaveBeenCalled()
	expect(temperature('hn', 'all')).toBe(0)
	click('.temp-sort')
	expect(ids()).toEqual(['zataz', 'hn', 'itconnect', 'graffica'])
	click('.order-undo')
	expect(ids()).toEqual(original.map((s) => s.id))
	expect(row('hn').hidden).toBe(true)
	const random = vi.spyOn(Math, 'random').mockReturnValue(0)
	click('.bulk-shuffle')
	random.mockRestore()
	expect(ids()).toEqual(['zataz', 'hn', 'itconnect', 'graffica'])
	click('.bulk-toggle')
	expect(
		getSettings()
			.sources.filter((s) => s.enabled)
			.map((s) => s.id)
	).toEqual(['hn'])
	sheet().close()
	openManageDialog()
	expect(row('hn').hidden).toBe(false)
})
