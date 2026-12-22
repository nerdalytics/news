import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setGeneratedAt } from '../src/availability.ts'
import { hiddenCount, hide } from '../src/hidden.ts'
import { checkHosted } from '../src/hosted-check.ts'
import { startFresh } from '../src/reset.ts'
import { DESC_MAX, getSettings, updateSettings } from '../src/settings.ts'
import { SOURCES } from '../src/sources/index.ts'
import { recordRead, temperature } from '../src/temperature.ts'
import { SWIPE_ACTIONS } from '../src/ui/gestures.ts'
import { openManageDialog } from '../src/ui/manage.ts'
import { invokeClose } from './dialog-command.ts'

vi.mock('../src/hosted-check.ts', () => ({ checkHosted: vi.fn(async () => {}) }))
vi.mock('../src/reset.ts', () => ({ startFresh: vi.fn(async () => {}) }))

const RESET_LABEL = 'Delete TheNews data'
const CONFIRM_LABEL = 'Confirm deletion'
const CONFIRM_WINDOW_MS = 5000

function sheet(): HTMLDialogElement {
	const dialog = document.querySelector<HTMLDialogElement>('dialog.sheet')
	if (!dialog) throw new Error('manage sheet not in the document')
	return dialog
}

function row(id: string): HTMLElement {
	const node = sheet().querySelector<HTMLElement>(`.src[data-id="${id}"]`)
	if (!node) throw new Error(`source row ${id} not rendered`)
	return node
}

function switchInput(label: string): HTMLInputElement {
	const rows = Array.from(sheet().querySelectorAll<HTMLElement>('.switch-row'))
	const match = rows.find((node) => node.textContent?.includes(label))
	const input = match?.querySelector<HTMLInputElement>('input.switch')
	if (!input) throw new Error(`switch ${label} not rendered`)
	return input
}

function swipeSelect(label: string): HTMLSelectElement {
	const rows = Array.from(sheet().querySelectorAll<HTMLElement>('.select-row'))
	const match = rows.find((node) => node.textContent?.includes(label))
	const select = match?.querySelector<HTMLSelectElement>('select')
	if (!select) throw new Error(`swipe select ${label} not rendered`)
	return select
}

function setChecked(input: HTMLInputElement, checked: boolean): void {
	input.checked = checked
	input.dispatchEvent(new Event('change', { bubbles: true }))
}

beforeEach(() => {
	vi.clearAllMocks()
	localStorage.clear()
	vi.stubGlobal(
		'matchMedia',
		vi.fn(() => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
	)
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		}
	)
	Element.prototype.scrollIntoView = vi.fn()
	Element.prototype.getAnimations = vi.fn(() => [])
	HTMLDialogElement.prototype.showModal = function () {
		this.setAttribute('open', '')
	}
	HTMLDialogElement.prototype.close = function () {
		this.removeAttribute('open')
		this.dispatchEvent(new Event('close'))
	}
	setGeneratedAt('hn', Date.now())
	updateSettings({
		theme: 'auto',
		layout: 'focus',
		newTab: false,
		descLines: DESC_MAX,
		showStatus: true,
		blockedMode: 'dim',
		swipe: {},
		sources: [
			{ id: 'hn', enabled: true },
			{ id: 'github', enabled: false },
		],
	})
})

afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
	Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
	Reflect.deleteProperty(Element.prototype, 'getAnimations')
	Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
	Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
	document.body.replaceChildren()
	localStorage.clear()
})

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
		invokeClose(sheet().querySelector<HTMLButtonElement>('.done')!)
		expect(sheet().open).toBe(false)
	})
})

describe('appearance and entry prefs', () => {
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

describe('reading statistics', () => {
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
		stats.querySelector<HTMLDetailsElement>('.stats-library')!.open = true
		for (const kind of ['favorites', 'blocked']) {
			stats.querySelector<HTMLButtonElement>(`.stats-manage-domains[data-kind="${kind}"]`)!.click()
			const manager = document.querySelector<HTMLDialogElement>('.domain-list-sheet')!
			manager.querySelector<HTMLButtonElement>('.domain-list-remove')!.click()
			invokeClose(manager.querySelector<HTMLButtonElement>('.done')!)
		}
		invokeClose(stats.querySelector<HTMLButtonElement>('.done')!)
		expect(sheet().querySelector('[data-kind="favorites"]')?.textContent).toBe(
			'Favorite domains (0)'
		)
		expect(sheet().querySelector('[data-kind="blocked"]')?.textContent).toBe('Blocked domains (0)')
	})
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

describe('focusSource', () => {
	it('opens search from the header even when Sources is collapsed and filters without changing picks', () => {
		openManageDialog('github')
		const sources = sheet().querySelector<HTMLButtonElement>('.sources-head')!
		const body = sheet().querySelector<HTMLElement>('.sheet-body')!
		body.scrollTop = 380
		sources.click()
		const button = sheet().querySelector<HTMLButtonElement>(
			'.sheet-head [aria-label="Search sources"]'
		)!
		button.click()
		const search = sheet().querySelector<HTMLInputElement>('.src-search')!
		expect(sources.getAttribute('aria-expanded')).toBe('true')
		expect(document.activeElement).toBe(search)
		expect(body.scrollTop).toBe(0)
		expect(button.getAttribute('aria-controls')).toBe(search.id)
		search.value = 'githbu'
		search.dispatchEvent(new Event('input'))
		expect(row('github').hidden).toBe(false)
		expect(row('hn').hidden).toBe(true)
		button.click()
		expect(search.value).toBe('githbu')
		search.value = ''
		search.dispatchEvent(new Event('input'))
		expect(row('hn').hidden).toBe(false)
		expect(
			getSettings()
				.sources.filter((source) => source.enabled)
				.map((source) => source.id)
		).toEqual(['hn'])
	})

	it('keeps search and sorting with the reading order and shows the first result from deep in the list', () => {
		openManageDialog('github')
		const body = sheet().querySelector<HTMLElement>('.sheet-body')!
		const preview = sheet().querySelector<HTMLElement>('.strip-preview')!
		const query = preview.querySelector<HTMLInputElement>('.src-search')!
		const sort = preview.querySelector<HTMLButtonElement>('.source-sort')!
		expect(sort.popoverTargetElement).toBe(sheet().querySelector('.source-tools'))
		body.scrollTop = 800
		query.focus()
		expect(body.scrollTop).toBe(800)
		query.value = 'github'
		query.dispatchEvent(new Event('input'))
		expect(body.scrollTop).toBe(0)
		expect(document.activeElement).toBe(query)
		expect(row('github').hidden).toBe(false)
		expect(row('hn').hidden).toBe(true)
		expect(sheet().querySelector<HTMLButtonElement>('.temp-sort')?.disabled).toBe(true)
	})

	it('highlights the requested row, scrolls only as needed and clears the highlight on pointerdown', () => {
		openManageDialog('hn')
		expect(row('hn').classList.contains('is-highlighted')).toBe(true)
		expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
		sheet().dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
		expect(row('hn').classList.contains('is-highlighted')).toBe(false)
	})
})

describe('source list and preview', () => {
	it('writes checkbox changes back and keeps ids that are not listed', () => {
		updateSettings({
			sources: [
				{ id: 'hn', enabled: true },
				{ id: 'zzz', enabled: false },
			],
		})
		openManageDialog()
		expect(
			Array.from(sheet().querySelectorAll<HTMLElement>('.src')).map((node) => node.dataset.id)
		).toEqual(['hn'])
		setChecked(row('hn').querySelector<HTMLInputElement>('.check') as HTMLInputElement, false)
		expect(getSettings().sources).toEqual([
			{ id: 'hn', enabled: false },
			{ id: 'zzz', enabled: false },
		])
	})

	it('previews only enabled sources and refreshes on change', () => {
		openManageDialog()
		const badges = (): string[] =>
			Array.from(sheet().querySelectorAll<HTMLElement>('.preview-badge')).map(
				(node) => node.dataset.id ?? ''
			)
		expect(badges()).toEqual(['hn'])
		setChecked(row('github').querySelector<HTMLInputElement>('.check') as HTMLInputElement, true)
		expect(badges()).toEqual(['hn', 'github'])
	})

	it('hints how each source is fetched beside the comments mark', () => {
		setGeneratedAt('lobsters', Date.now())
		setGeneratedAt('techcrunch', Date.now())
		updateSettings({
			sources: [
				{ id: 'hn', enabled: true },
				{ id: 'lobsters', enabled: true },
				{ id: 'techcrunch', enabled: true },
			],
		})
		openManageDialog()
		expect(row('hn').querySelector('.src-tag')?.textContent).toBe(
			'English · Top stories · comments · browser'
		)
		expect(row('lobsters').querySelector('.src-tag')?.textContent).toBe(
			'English · Hottest stories · comments · API'
		)
		expect(row('techcrunch').querySelector('.src-tag')?.textContent).toBe(
			'English · Startups and technology · RSS'
		)
	})
})

describe('availability changes', () => {
	it('re-renders the open sheet when a hosted source becomes unavailable', () => {
		const hosted = SOURCES.find((source) => source.hosted)
		if (!hosted) throw new Error('catalogue has no hosted source')
		setGeneratedAt(hosted.id, Date.now())
		updateSettings({
			sources: [
				{ id: 'hn', enabled: true },
				{ id: hosted.id, enabled: true },
			],
		})
		openManageDialog()
		expect(sheet().querySelector(`.src[data-id="${hosted.id}"]`)).not.toBeNull()
		setGeneratedAt(hosted.id, undefined)
		expect(sheet().querySelector(`.src[data-id="${hosted.id}"]`)).toBeNull()
	})
})

describe('source groups', () => {
	it('renders the groups as a color legend instead of list sections', () => {
		openManageDialog()
		const legend = sheet().querySelectorAll('.src-legend .src-legend-item')
		expect(legend.length).toBe(6)
		expect(sheet().querySelectorAll('.src-group')).toHaveLength(0)
	})

	it('tints each source with a dot instead of the whole row', () => {
		openManageDialog()
		expect(row('hn').querySelector('.src-dot')).not.toBeNull()
	})
})

describe('temperature', () => {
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
		const select = sheet().querySelector<HTMLSelectElement>('.temp-window')!
		const hint = sheet().querySelector<HTMLElement>('.temp-hint')!
		expect(sheet().querySelector('.temp-label')?.textContent).toBe('Cooling time')
		expect(select.getAttribute('aria-describedby')).toBe(hint.id)
		expect(hint.textContent).toContain("Open a link or scroll to raise a source's temperature.")
		setChecked(row('github').querySelector<HTMLInputElement>('.check')!, true)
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
})

describe('bulk actions', () => {
	function bulkToggle(): HTMLButtonElement {
		return sheet().querySelector<HTMLButtonElement>('.bulk-toggle') as HTMLButtonElement
	}

	it('offers sorting and bulk actions without changing the source position', () => {
		openManageDialog()
		const tools = sheet().querySelector<HTMLElement>('.source-tools')!
		const body = sheet().querySelector<HTMLElement>('.sheet-body')!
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
		setChecked(row('github').querySelector<HTMLInputElement>('.check')!, true)
		expect(bulkToggle().textContent).toBe('Disable all')
		expect(sheet().querySelector('.source-count')?.textContent).toBe('2 enabled · 2 available')
		setChecked(row('hn').querySelector<HTMLInputElement>('.check')!, false)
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
})

describe('source order undo', () => {
	const ids = (): string[] => getSettings().sources.map((source) => source.id)
	const undo = (): HTMLButtonElement => sheet().querySelector<HTMLButtonElement>('.order-undo')!
	const status = (): HTMLElement => sheet().querySelector<HTMLElement>('.order-status')!
	const sort = (): void => sheet().querySelector<HTMLButtonElement>('.temp-sort')!.click()
	const check = (id: string): HTMLInputElement => row(id).querySelector<HTMLInputElement>('.check')!
	const move = (id: string, key: string): void => {
		row(id)
			.querySelector<HTMLElement>('.handle')!
			.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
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
		sheet().querySelector<HTMLButtonElement>('.bulk-shuffle')!.click()
		random.mockRestore()
		expect(ids()).toEqual(['github', 'hn', 'devto'])
		expect(status().textContent).toBe('TheNews shuffled the enabled sources.')
		sheet().querySelector<HTMLButtonElement>('.bulk-toggle')!.click()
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
		const search = sheet().querySelector<HTMLInputElement>('.src-search')!
		search.value = 'github'
		search.dispatchEvent(new Event('input'))
		undo().click()
		expect(ids()).toEqual(['hn', 'github'])
		expect(search.value).toBe('github')
		expect(row('hn').hidden).toBe(true)
		expect(row('github').hidden).toBe(false)
		expect(row('github').querySelector<HTMLButtonElement>('.handle')!.disabled).toBe(true)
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
})

describe('source activation', () => {
	const check = (id: string): HTMLInputElement => {
		const input = row(id).querySelector<HTMLInputElement>('input.check')
		if (!input) throw new Error(`check for ${id} missing`)
		return input
	}
	const close = (): void => {
		invokeClose(sheet().querySelector<HTMLButtonElement>('.done')!)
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
		const done = sheet().querySelector<HTMLButtonElement>('.done')!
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
})

describe('sheet sections', () => {
	function sourcesToggle(): HTMLButtonElement {
		return sheet().querySelector<HTMLButtonElement>('.sources-head')!
	}

	function settingsSection(): HTMLDetailsElement {
		return sheet().querySelector<HTMLDetailsElement>('details.sheet-section')!
	}

	it('keeps the expanded Sources control above the scroll area and Settings inside it', () => {
		openManageDialog()
		const toggle = sourcesToggle()
		const body = sheet().querySelector<HTMLElement>('.sheet-body')!
		const sources = body.querySelector<HTMLElement>('.sources-wrap')!
		expect(toggle.textContent).toBe('Sources')
		expect(toggle.parentElement).toBe(sheet())
		expect(toggle.nextElementSibling).toBe(body)
		expect(toggle.getAttribute('aria-expanded')).toBe('true')
		expect(toggle.getAttribute('aria-controls')).toBe(sources.id)
		expect(sources.hidden).toBe(false)
		expect(sources.querySelector('.src-list')).not.toBeNull()
		expect(body.contains(settingsSection())).toBe(true)
		expect(settingsSection().querySelector('summary')?.textContent).toBe('Settings')
		expect(settingsSection().open).toBe(false)
	})

	it('collapses only Sources and restores the filtered list when reopened', () => {
		openManageDialog()
		const toggle = sourcesToggle()
		const sources = sheet().querySelector<HTMLElement>('.sources-wrap')!
		const search = sources.querySelector<HTMLInputElement>('.src-search')!
		search.value = 'github'
		search.dispatchEvent(new Event('input'))
		toggle.click()
		expect(sources.hidden).toBe(true)
		expect(toggle.getAttribute('aria-expanded')).toBe('false')
		expect(sources.contains(settingsSection())).toBe(false)
		toggle.click()
		expect(sources.hidden).toBe(false)
		expect(toggle.getAttribute('aria-expanded')).toBe('true')
		expect(sheet().querySelector<HTMLInputElement>('.src-search')?.value).toBe('github')
		expect(row('github').hidden).toBe(false)
		expect(row('hn').hidden).toBe(true)
	})

	it('toggles Settings from its header', () => {
		openManageDialog()
		const settings = settingsSection()
		settings.querySelector('summary')?.click()
		expect(settings.open).toBe(true)
		settings.querySelector('summary')?.click()
		expect(settings.open).toBe(false)
	})

	it('brings the preferences into view without collapsing Sources', () => {
		openManageDialog()
		const settings = settingsSection()
		const prefs = settings.querySelector<HTMLElement>('.prefs')!
		prefs.scrollIntoView = vi.fn()
		settings.open = true
		settings.dispatchEvent(new Event('toggle'))
		expect(prefs.scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' })
		expect(sourcesToggle().getAttribute('aria-expanded')).toBe('true')
	})

	it('returns to the previous source position when settings closes', () => {
		openManageDialog()
		const settings = settingsSection()
		const body = sheet().querySelector<HTMLElement>('.sheet-body')!
		body.scrollTop = 200
		body.scrollTo = vi.fn()
		settings.open = true
		settings.dispatchEvent(new Event('toggle'))
		body.scrollTop = 1200
		settings.open = false
		settings.dispatchEvent(new Event('toggle'))
		expect(body.scrollTo).toHaveBeenLastCalledWith({ top: 200, behavior: 'instant' })
	})

	it('shows Settings from the top after Sources collapses and clears the previous scroll position', () => {
		openManageDialog()
		const settings = settingsSection()
		const body = sheet().querySelector<HTMLElement>('.sheet-body')!
		body.scrollTo = vi.fn()
		body.scrollTop = 500
		settings.open = true
		settings.dispatchEvent(new Event('toggle'))
		body.scrollTop = 1200
		sourcesToggle().click()
		expect(settings.open).toBe(true)
		expect(body.scrollTop).toBe(0)
		settings.open = false
		settings.dispatchEvent(new Event('toggle'))
		expect(body.scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' })
	})

	it('keeps search at the top when closing Settings after using the search shortcut', () => {
		openManageDialog('github')
		const settings = settingsSection()
		const body = sheet().querySelector<HTMLElement>('.sheet-body')!
		body.scrollTo = vi.fn()
		body.scrollTop = 500
		settings.open = true
		settings.dispatchEvent(new Event('toggle'))
		sheet().querySelector<HTMLButtonElement>('.find-source')!.click()
		expect(document.activeElement).toBe(sheet().querySelector('.src-search'))
		expect(body.scrollTop).toBe(0)
		settings.open = false
		settings.dispatchEvent(new Event('toggle'))
		expect(body.scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' })
	})

	it('keeps settings in view when a hosted source becomes available', () => {
		setGeneratedAt('lobsters', undefined)
		updateSettings({
			sources: [...getSettings().sources, { id: 'lobsters', enabled: false }],
		})
		openManageDialog()
		const settings = settingsSection()
		const body = sheet().querySelector<HTMLElement>('.sheet-body')!
		const prefs = settings.querySelector<HTMLElement>('.prefs')!
		body.scrollTop = 500
		body.scrollTo = vi.fn()
		settings.open = true
		vi.spyOn(body, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 148, 400, 600))
		vi.spyOn(settings.querySelector('summary')!, 'getBoundingClientRect').mockReturnValue(
			new DOMRect(0, 148, 400, 48)
		)
		vi.spyOn(prefs, 'getBoundingClientRect')
			.mockReturnValueOnce(new DOMRect(0, 196, 400, 800))
			.mockReturnValue(new DOMRect(0, 496, 400, 800))
		setGeneratedAt('lobsters', Date.now())
		expect(row('lobsters')).not.toBeNull()
		expect(body.scrollTop).toBe(800)
	})

	it('does not snap back to settings while the reader has scrolled into sources', () => {
		setGeneratedAt('lobsters', undefined)
		openManageDialog()
		const settings = settingsSection()
		const body = sheet().querySelector<HTMLElement>('.sheet-body')!
		body.scrollTop = 500
		body.scrollTo = vi.fn()
		settings.open = true
		vi.spyOn(body, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 148, 400, 600))
		vi.spyOn(settings.querySelector('summary')!, 'getBoundingClientRect').mockReturnValue(
			new DOMRect(0, 400, 400, 48)
		)
		setGeneratedAt('lobsters', Date.now())
		expect(body.scrollTop).toBe(500)
		expect(body.scrollTo).not.toHaveBeenCalled()
	})

	it('ignores a queued section toggle after the sheet is closed', () => {
		openManageDialog()
		const settings = settingsSection()
		const body = sheet().querySelector<HTMLElement>('.sheet-body')!
		body.scrollTo = vi.fn()
		sheet().close()
		settings.open = true
		settings.dispatchEvent(new Event('toggle'))
		expect(body.scrollTo).not.toHaveBeenCalled()
		expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
	})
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
	const click = (selector: string) => sheet().querySelector<HTMLButtonElement>(selector)!.click()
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

describe('lazy settings artwork', () => {
	function observe() {
		const targets = new Set<Element>()
		let notify: (entries: { target: Element; isIntersecting: boolean }[]) => void
		vi.stubGlobal(
			'IntersectionObserver',
			class {
				constructor(callback: typeof notify) {
					notify = callback
				}
				observe(target: Element) {
					targets.add(target)
				}
				unobserve(target: Element) {
					targets.delete(target)
				}
				disconnect() {
					targets.clear()
				}
			}
		)
		return {
			targets,
			intersect(target: Element, isIntersecting = true) {
				notify([{ target, isIntersecting }])
			},
		}
	}

	it('keeps offscreen sources searchable and interactive, then paints their current heat once', () => {
		const observer = observe()
		openManageDialog()
		const github = row('github')
		expect(observer.targets.has(github)).toBe(true)
		observer.intersect(github, false)
		expect(github.querySelector('svg')).toBeNull()
		expect(github.querySelector('.check')?.getAttribute('aria-label')).toBe('GitHub')
		expect(github.querySelector('.src-filter')?.getAttribute('aria-label')).toBeTruthy()
		const input = sheet().querySelector<HTMLInputElement>('.src-search')!
		input.value = 'githbu'
		input.dispatchEvent(new Event('input'))
		expect(row('hn').hidden).toBe(true)
		sheet().querySelector<HTMLButtonElement>('.bulk-toggle')!.click()
		expect(getSettings().sources.find((s) => s.id === 'github')?.enabled).toBe(true)
		recordRead('github')
		const period = sheet().querySelector<HTMLSelectElement>('.temp-window')!
		period.value = 'all'
		period.dispatchEvent(new Event('change'))
		observer.intersect(github)
		observer.intersect(github)
		expect(github.querySelectorAll('.thermo')).toHaveLength(1)
		expect(github.querySelector<SVGElement>('.thermo')?.style.getPropertyValue('--heat')).toBe('1')
		expect(github.querySelectorAll('button .icon')).toHaveLength(2)
		expect(observer.targets.has(github)).toBe(false)
		expect(row('hn').querySelector('.thermo')).toBeNull()
	})

	it('stops work for replaced previews and closed or replaced sheets', () => {
		const observer = observe()
		openManageDialog()
		const badge = sheet().querySelector('.preview-badge')!
		expect(observer.targets.has(badge)).toBe(true)
		setChecked(row('github').querySelector<HTMLInputElement>('.check')!, true)
		expect(sheet().querySelector('.preview-badge')).toBe(badge)
		setChecked(row('hn').querySelector<HTMLInputElement>('.check')!, false)
		expect(observer.targets.has(badge)).toBe(false)
		const old = row('hn')
		openManageDialog()
		expect(observer.targets.has(old)).toBe(false)
		const fresh = row('hn')
		expect(observer.targets.has(fresh)).toBe(true)
		sheet().close()
		expect(observer.targets.size).toBe(0)
		observer.intersect(fresh)
		expect(fresh.querySelector('svg')).toBeNull()
	})
})
