import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getBlocklist, getSettings, setBlocklist, updateSettings } from '../src/settings'
import { openBlocklistDialog } from '../src/ui/blocklist-dialog'
import { invokeClose } from './dialog-command'

vi.mock('../src/cache', () => ({
	peek: () => ({
		items: [
			{ title: 'Rust release', url: 'https://rust.example/release' },
			{ title: 'TypeScript release', url: 'https://typescript.example/release' },
		],
	}),
}))

beforeEach(() => {
	localStorage.clear()
	updateSettings({ blocklists: {}, blockedMode: 'dim' })
	HTMLDialogElement.prototype.showModal = function () {
		this.setAttribute('open', '')
	}
	HTMLDialogElement.prototype.close = function () {
		this.removeAttribute('open')
		this.dispatchEvent(new Event('close'))
	}
})

afterEach(() => {
	Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
	Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
	document.body.replaceChildren()
})

function fields(dialog: HTMLDialogElement) {
	return {
		keywords: dialog.querySelector<HTMLTextAreaElement>('.blocklist-keywords')!,
		advanced: dialog.querySelector<HTMLInputElement>('.blocklist-advanced')!,
		mode: dialog.querySelector<HTMLSelectElement>('select')!,
		save: dialog.querySelector<HTMLButtonElement>('.primary-btn')!,
	}
}

describe('blocklist editing', () => {
	it('rejects invalid overrides without losing edits or replacing the saved working filter', () => {
		setBlocklist('hn', { keywords: ['rust'], advanced: '', mode: 'dim' })
		const dialog = openBlocklistDialog('hn')
		const { keywords, advanced, mode, save } = fields(dialog)
		keywords.value = 'typescript\nAI'
		mode.value = 'hide'
		advanced.value = '(['
		advanced.dispatchEvent(new Event('input'))
		expect(advanced.getAttribute('aria-invalid')).toBe('true')
		expect(advanced.validity.customError).toBe(true)
		expect(dialog.querySelector('.blocklist-count')?.textContent).toBe(
			'Preview unavailable until the regular expression is valid.'
		)
		save.click()
		expect(dialog.open).toBe(true)
		expect(getBlocklist('hn')).toEqual({ keywords: ['rust'], advanced: '', mode: 'dim' })
		expect(keywords.value).toBe('typescript\nAI')
		expect(advanced.value).toBe('([')
		expect(document.activeElement).toBe(advanced)
	})

	it('saves a corrected expression and clears the error without dropping the keyword list', () => {
		const dialog = openBlocklistDialog('hn')
		const { keywords, advanced, save } = fields(dialog)
		keywords.value = ' rust, rust\nTypeScript '
		advanced.value = '('
		save.click()
		advanced.value = '^Rust'
		advanced.dispatchEvent(new Event('input'))
		expect(advanced.getAttribute('aria-invalid')).toBe('false')
		expect(advanced.validity.customError).toBe(false)
		expect(dialog.querySelector('.blocklist-error')?.textContent).toBe('')
		expect(dialog.querySelector('.blocklist-count')?.textContent).toBe(
			'1 of 2 current entries match'
		)
		save.click()
		expect(dialog.open).toBe(false)
		expect(getBlocklist('hn')).toEqual({
			keywords: ['rust', 'TypeScript'],
			advanced: '^Rust',
			mode: 'dim',
		})
	})

	it('lets a legacy invalid expression be cleared so the retained keywords work again', () => {
		setBlocklist('hn', { keywords: ['rust'], advanced: '(', mode: 'dim' })
		const dialog = openBlocklistDialog('hn')
		const { advanced, save } = fields(dialog)
		expect(advanced.getAttribute('aria-invalid')).toBe('true')
		advanced.value = '  '
		advanced.dispatchEvent(new Event('input'))
		expect(advanced.getAttribute('aria-invalid')).toBe('false')
		expect(dialog.querySelector('.blocklist-count')?.textContent).toBe(
			'1 of 2 current entries match'
		)
		save.click()
		expect(dialog.open).toBe(false)
		expect(getBlocklist('hn')).toEqual({ keywords: ['rust'], advanced: '', mode: 'dim' })
	})

	it('allows clearing every filter and keeps Cancel from persisting pending edits', () => {
		setBlocklist('hn', { keywords: ['rust'], advanced: '^Rust', mode: 'dim' })
		let dialog = openBlocklistDialog('hn')
		let inputs = fields(dialog)
		inputs.keywords.value = 'TypeScript'
		inputs.advanced.value = ''
		inputs.mode.value = 'hide'
		invokeClose(dialog.querySelector<HTMLButtonElement>('.link-btn')!)
		expect(getBlocklist('hn')).toEqual({ keywords: ['rust'], advanced: '^Rust', mode: 'dim' })
		dialog = openBlocklistDialog('hn')
		inputs = fields(dialog)
		inputs.keywords.value = ''
		inputs.advanced.value = ''
		inputs.save.click()
		expect(dialog.open).toBe(false)
		expect(getBlocklist('hn')).toEqual({ keywords: [], advanced: '', mode: 'dim' })
	})

	it('saves the matching-entry choice only for this source and restores it on reopen', () => {
		updateSettings({ blockedMode: 'hide' })
		setBlocklist('github', { keywords: ['rust'], advanced: '', mode: 'dim' })
		const dialog = openBlocklistDialog('hn')
		const { keywords, mode, save } = fields(dialog)
		expect(mode.value).toBe('dim')
		keywords.value = 'rust'
		mode.value = 'hide'
		mode.dispatchEvent(new Event('change'))
		expect(getBlocklist('hn').mode).toBe('dim')
		save.click()
		expect(getBlocklist('hn')).toEqual({ keywords: ['rust'], advanced: '', mode: 'hide' })
		expect(getSettings().blockedMode).toBe('hide')
		expect(getBlocklist('github').mode).toBe('dim')
		expect(fields(openBlocklistDialog('hn')).mode.value).toBe('hide')
	})

	it('remembers Hide entries when there are no keywords yet', () => {
		const dialog = openBlocklistDialog('hn')
		const { mode, save } = fields(dialog)
		mode.value = 'hide'
		save.click()
		expect(getBlocklist('hn')).toEqual({ keywords: [], advanced: '', mode: 'hide' })
		expect(fields(openBlocklistDialog('hn')).mode.value).toBe('hide')
	})

	it('keeps visible labels and connects instructions and validation with the fields', () => {
		const dialog = openBlocklistDialog('hn')
		const { keywords, advanced, mode } = fields(dialog)
		expect(mode.labels?.[0]?.querySelector('span')?.textContent).toBe('Matching entries')
		expect([...mode.options].map((option) => [option.value, option.textContent])).toEqual([
			['dim', 'Dim and cross out'],
			['hide', 'Hide entries'],
		])
		expect(keywords.labels?.[0]?.textContent).toBe('Blocklist keywords')
		expect(advanced.labels?.[0]?.textContent).toBe('Advanced regular expression')
		expect(keywords.getAttribute('aria-describedby')).toBe('blocklist-hint')
		expect(advanced.getAttribute('aria-describedby')).toBe(
			'blocklist-advanced-hint blocklist-error'
		)
		expect(dialog.querySelector('#blocklist-error')?.getAttribute('role')).toBe('status')
	})
})
