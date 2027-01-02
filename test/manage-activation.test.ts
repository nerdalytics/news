import { requiredElement } from './required.ts'
import './manage-setup.ts'
import { expect, it, vi } from 'vitest'
import { getSettings, updateSettings } from '../src/settings.ts'
import { openManageDialog } from '../src/ui/settings/dialog.ts'
import { invokeClose } from './dialog-command.ts'
import { row, setChecked, sheet } from './manage-controls.ts'

const check = (id: string): HTMLInputElement => {
	const input = row(id).querySelector<HTMLInputElement>('input.check')
	if (!input) throw new Error(`check for ${id} missing`)
	return input
}
const close = (): void => {
	invokeClose(requiredElement<HTMLButtonElement>('.done', sheet()))
}

it('selects an individually enabled source after saving its enabled state', () => {
	const onEnable = vi.fn((id: string) => {
		expect(getSettings().sources.find((source) => source.id === id)?.enabled).toBe(true)
	})
	openManageDialog(undefined, onEnable)
	setChecked(check('github'), true)
	expect(onEnable).toHaveBeenCalledWith('github')
	expect(sheet().open).toBe(true)
	close()
	expect(onEnable).toHaveBeenCalledTimes(1)
})

it('selects each individual enable in the order it was requested', () => {
	const onEnable = vi.fn()
	updateSettings({
		sources: [
			{ id: 'hn', enabled: true },
			{ id: 'github', enabled: false },
			{ id: 'devto', enabled: false },
		],
	})
	openManageDialog(undefined, onEnable)
	setChecked(check('github'), true)
	setChecked(check('devto'), true)
	close()
	expect(onEnable.mock.calls).toEqual([['github'], ['devto']])
})

it('leaves disable selection to the source list synchronization', () => {
	const onEnable = vi.fn()
	openManageDialog(undefined, onEnable)
	setChecked(check('hn'), false)
	close()
	expect(onEnable).not.toHaveBeenCalled()
})

it('does not re-select an earlier enable after it was disabled before close', () => {
	const onEnable = vi.fn()
	openManageDialog(undefined, onEnable)
	setChecked(check('github'), true)
	setChecked(check('github'), false)
	close()
	expect(onEnable.mock.calls).toEqual([['github']])
})

it('targets its own sheet with a native close command', () => {
	openManageDialog()
	const done = requiredElement<HTMLButtonElement>('.done', sheet())
	expect(done.commandForElement).toBe(sheet())
	invokeClose(done)
	expect(sheet().open).toBe(false)
})

it.each([false, true])(
	'does not select on bulk enable, including one changed source (%s)',
	(several) => {
		const onEnable = vi.fn()
		updateSettings({
			sources: [
				{ id: 'hn', enabled: true },
				{ id: 'github', enabled: false },
				...(several ? [{ id: 'devto', enabled: false }] : []),
			],
		})
		openManageDialog(undefined, onEnable)
		sheet().querySelector<HTMLButtonElement>('.bulk-toggle')?.click()
		close()
		expect(onEnable).not.toHaveBeenCalled()
	}
)

it('does not replace an individual selection with a later bulk enable', () => {
	const onEnable = vi.fn()
	updateSettings({
		sources: [
			{ id: 'hn', enabled: true },
			{ id: 'github', enabled: false },
			{ id: 'devto', enabled: false },
		],
	})
	openManageDialog(undefined, onEnable)
	setChecked(check('github'), true)
	sheet().querySelector<HTMLButtonElement>('.bulk-toggle')?.click()
	close()
	expect(onEnable.mock.calls).toEqual([['github']])
})
