import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getBlocklist, getSettings, setBlocklist, updateSettings } from '../src/settings'
import { DAY, HOUR, MINUTE, WEEK } from '../src/time'
import { openBlocklistDialog } from '../src/ui/blocklist-dialog'
import { invokeClose } from './dialog-command'

vi.mock('../src/cache', () => ({
	peek: () => ({
		items: [
			{ title: 'Rust release', url: 'https://rust.example/release', time: Date.now() - HOUR },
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
	it('shows saved ages from oldest to newest with Now at the right edge', () => {
		const age = { min: 15 * MINUTE, max: 52 * WEEK }
		setBlocklist('hn', { keywords: [], advanced: '', mode: 'dim', age })
		const dialog = openBlocklistDialog('hn')
		const [left, right] = dialog.querySelectorAll<HTMLInputElement>('.age-track input')
		expect(left!.labels?.[0]?.textContent).toContain('Maximum age')
		expect(right!.labels?.[0]?.textContent).toContain('Minimum age')
		expect(
			[...dialog.querySelectorAll('.age-labels strong')].map((node) => node.textContent)
		).toEqual(['52 weeks', '15 minutes'])
		left!.stepDown()
		left!.dispatchEvent(new Event('input'))
		expect(left!.getAttribute('aria-valuetext')).toBe('No limit')
		right!.stepUp()
		right!.dispatchEvent(new Event('input'))
		expect(right!.getAttribute('aria-valuetext')).toBe('Now')
		expect(getBlocklist('hn').age).toEqual(age)
	})

	it('saves an age range on its own and lets each source reset it without losing keywords', () => {
		const dialog = openBlocklistDialog('hn')
		const sliders = () => [...dialog.querySelectorAll<HTMLInputElement>('input[type=range]')]
		const move = (input: HTMLInputElement, direction: number, label: string) => {
			while (input.getAttribute('aria-valuetext') !== label) {
				const previous = input.valueAsNumber
				input.valueAsNumber += direction
				if (input.valueAsNumber === previous) break
				input.dispatchEvent(new Event('input'))
			}
			expect(input.getAttribute('aria-valuetext')).toBe(label)
		}
		expect(sliders()).toHaveLength(2)
		const [left, right] = sliders()
		move(left!, 1, '4 weeks')
		move(right!, -1, '2 hours')
		expect(Number(left!.max)).toBe(right!.valueAsNumber - 1)
		expect(Number(right!.min)).toBe(left!.valueAsNumber + 1)
		expect(dialog.querySelector('.age-count')?.textContent).toBe('1 of 2 articles hidden by age')
		expect(getSettings().blocklists.hn).toBeUndefined()
		fields(dialog).save.click()
		expect(getBlocklist('hn').age).toEqual({ min: 2 * HOUR, max: 28 * DAY })
		expect(getBlocklist('github').age).toBeUndefined()
		openBlocklistDialog('hn')
		expect(sliders().map((input) => input.getAttribute('aria-valuetext'))).toEqual([
			'4 weeks',
			'2 hours',
		])
		dialog.querySelector<HTMLButtonElement>('.age-reset')!.click()
		expect(dialog.querySelector('.age-count')?.textContent).toBe('0 of 2 articles hidden by age')
		fields(dialog).keywords.value = 'rust'
		fields(dialog).save.click()
		expect(getBlocklist('hn')).toEqual({ keywords: ['rust'], advanced: '', mode: 'dim' })
	})

	it('can limit only one end and cancel a change without touching the saved range', () => {
		const dialog = openBlocklistDialog('hn')
		const min = dialog.querySelector<HTMLInputElement>('#age-min')!
		expect(min.labels?.[0]?.textContent).toContain('Minimum age')
		min.stepDown()
		min.dispatchEvent(new Event('input'))
		fields(dialog).save.click()
		const saved = getBlocklist('hn').age
		expect(saved?.min).toBeGreaterThan(0)
		expect(saved?.max).toBeNull()
		openBlocklistDialog('hn')
		dialog.querySelector<HTMLButtonElement>('.age-reset')!.click()
		invokeClose(dialog.querySelector<HTMLButtonElement>('.link-btn')!)
		expect(getBlocklist('hn').age).toEqual(saved)
		openBlocklistDialog('hn')
		dialog.querySelector<HTMLButtonElement>('.age-reset')!.click()
		fields(dialog).save.click()
		expect(getSettings().blocklists.hn).toBeUndefined()
	})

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
			'Fix the regular expression to see the preview.'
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
