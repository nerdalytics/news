import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hiddenCount, hide, showAllHidden } from '../src/hidden'
import { markRead, markUnread } from '../src/read'
import { updateSettings } from '../src/settings'
import { SOURCES } from '../src/sources/index'
import { GROUPS } from '../src/sources/types'
import { record, recordClick, recordOpen, recordRefresh, recordScroll } from '../src/stats'
import { recordHeat } from '../src/temperature'
import { openStatsDialog } from '../src/ui/stats-dialog'
import { invokeClose } from './dialog-command'

const NOW = new Date(2026, 11, 11, 12).getTime()
const DAY = 86_400_000
const READ_URL = 'https://stats-test.example/read'

function dialog(): HTMLDialogElement {
	return document.querySelector<HTMLDialogElement>('.stats-sheet')!
}

function metric(root: ParentNode, label: string): HTMLElement {
	return [...root.querySelectorAll<HTMLElement>('.stats-metric')].find(
		(card) => card.querySelector('dt')?.textContent === label
	)!
}

function value(root: ParentNode, label: string): string | null {
	return metric(root, label).querySelector('.stats-value')!.textContent
}

function period(label: string): HTMLButtonElement {
	return [...dialog().querySelectorAll<HTMLButtonElement>('.stats-period')].find(
		(button) => button.getAttribute('aria-label') === label
	)!
}

beforeEach(() => {
	vi.useFakeTimers()
	vi.setSystemTime(NOW)
	localStorage.clear()
	showAllHidden()
	markUnread(READ_URL)
	updateSettings({ blocked: [], favorites: [], sources: [] })
	HTMLDialogElement.prototype.showModal = function () {
		this.setAttribute('open', '')
	}
	HTMLDialogElement.prototype.close = function () {
		this.removeAttribute('open')
		this.dispatchEvent(new Event('close'))
	}
})

afterEach(() => {
	vi.useRealTimers()
	Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
	Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
	document.body.replaceChildren()
})

describe('reading statistics', () => {
	it('keeps all five periods and switches exact totals and daily averages', () => {
		recordOpen('hn', new Date(2025, 0, 1).getTime())
		recordOpen('hn', NOW - 8 * DAY)
		recordOpen('hn', NOW - DAY)
		recordOpen('hn', NOW)
		recordOpen('github', NOW)
		recordClick('hn', NOW)
		recordRefresh('github', NOW)
		recordScroll('hn', 12345.6, NOW)
		openStatsDialog()
		const activity = dialog().querySelector('.stats-period-content')!
		expect(
			[...dialog().querySelectorAll('.stats-period')].map((button) => button.textContent)
		).toEqual(['Today', 'Week', 'Month', 'Year', 'Total'])
		expect(period('This week').getAttribute('aria-pressed')).toBe('true')
		expect(value(activity, 'Source opens')).toBe('3')
		expect(metric(activity, 'Source opens').querySelector('.stats-note')?.textContent).toBe(
			'0.6 / day'
		)
		expect(value(activity, 'Link clicks')).toBe('1')
		expect(value(activity, 'Refreshes')).toBe('1')
		expect(value(activity, 'Scroll distance')).toBe('12,346')
		period('Today').click()
		expect(value(activity, 'Source opens')).toBe('2')
		expect(metric(activity, 'Source opens').querySelector('.stats-note')?.textContent).toBe(
			'2.0 / day'
		)
		expect(period('This week').getAttribute('aria-pressed')).toBe('false')
		period('This month').click()
		expect(value(activity, 'Source opens')).toBe('4')
		period('This year').click()
		expect(value(activity, 'Source opens')).toBe('4')
		period('Total').click()
		expect(value(activity, 'Source opens')).toBe('5')
	})

	it('keeps saved library counts and restores hidden entries in place', () => {
		hide('https://stats-test.example/hidden')
		markRead(READ_URL)
		updateSettings({ blocked: ['blocked.example'], favorites: ['one.example', 'two.example'] })
		openStatsDialog()
		const library = dialog().querySelector('.stats-library')!
		library.querySelector('summary')!.click()
		expect(value(library, 'Hidden entries')).toBe('1')
		expect(value(library, 'Blocked domains')).toBe('1')
		expect(value(library, 'Favorite domains')).toBe('2')
		expect(value(library, 'Distinct links opened')).toBe('1')
		expect(library.textContent).toContain('Up to 500 remembered links')
		library.querySelector<HTMLButtonElement>('.stats-restore')!.click()
		expect(hiddenCount()).toBe(0)
		expect(value(library, 'Hidden entries')).toBe('0')
		expect(library.querySelector('.stats-restore')).toBeNull()
		expect(document.activeElement).toBe(library.querySelector('.stats-hidden'))
	})

	it('makes saved domains recoverable and updates counts when the manager closes', () => {
		updateSettings({ blocked: ['blocked.example'], favorites: ['favorite.example'] })
		openStatsDialog()
		const library = dialog().querySelector<HTMLDetailsElement>('.stats-library')!
		expect(library.open).toBe(false)
		library.querySelector('summary')!.click()
		for (const [kind, label] of [
			['blocked', 'Blocked domains'],
			['favorites', 'Favorite domains'],
		]) {
			library.querySelector<HTMLButtonElement>(`[data-kind="${kind}"]`)!.click()
			const manager = document.querySelector<HTMLDialogElement>('.domain-list-sheet')!
			manager.querySelector<HTMLButtonElement>('.domain-list-remove')!.click()
			invokeClose(manager.querySelector<HTMLButtonElement>('.done')!)
			expect(value(library, label!)).toBe('0')
			expect(dialog().open).toBe(true)
		}
	})

	it('explains empty activity and keeps every breakdown available in disclosures', () => {
		openStatsDialog()
		expect(dialog().querySelector('.stats-empty')?.textContent).toContain('No activity recorded')
		expect(dialog().querySelector<HTMLDetailsElement>('.stats-groups')?.open).toBe(false)
		expect(dialog().querySelectorAll('.stats-group')).toHaveLength(GROUPS.length)
		expect(dialog().querySelectorAll('.stats-source')).toHaveLength(SOURCES.length)
		expect(dialog().querySelector<HTMLDetailsElement>('.stats-explainer')?.open).toBe(false)
	})

	it('includes disabled and zero-activity sources, ranked by exact seven-day heat', () => {
		recordHeat('hn', 1.25, NOW)
		recordHeat('github', 3.5, NOW)
		record('opens', 'github', 17, NOW)
		recordClick('github', NOW)
		recordRefresh('github', NOW)
		recordScroll('github', 98765.4, NOW)
		openStatsDialog()
		const rows = [...dialog().querySelectorAll<HTMLElement>('.stats-source')]
		expect(rows).toHaveLength(SOURCES.length)
		expect(rows.slice(0, 2).map((row) => row.dataset.source)).toEqual(['github', 'hn'])
		expect(rows[0]!.querySelector('.stats-heat-value strong')?.textContent).toBe('3.5')
		const details = rows[0]!.querySelector('details')!
		expect(details.open).toBe(false)
		details.querySelector('summary')!.click()
		expect(details.open).toBe(true)
		expect(value(details, 'Source opens')).toBe('17')
		expect(value(details, 'Link clicks')).toBe('1')
		expect(value(details, 'Refreshes')).toBe('1')
		expect(value(details, 'Scroll distance')).toBe('98,765')
		expect(details.textContent).toContain('Cadence adjustment ×1.0')
		expect(dialog().querySelector('[data-source="cisakev"]')?.textContent).toContain(
			'Cadence adjustment ×12.0'
		)
		expect(dialog().textContent).toContain('half-life of seven days')
	})

	it('preserves every group and its aggregate counters and heat', () => {
		recordHeat('hn', 2, NOW)
		recordHeat('github', 3, NOW)
		record('opens', 'hn', 7, NOW)
		record('opens', 'github', 5, NOW)
		recordClick('hn', NOW)
		recordRefresh('github', NOW)
		recordScroll('hn', 1234, NOW)
		openStatsDialog()
		const groups = [...dialog().querySelectorAll<HTMLDetailsElement>('.stats-group')]
		expect(groups).toHaveLength(GROUPS.length)
		const community = groups.find((group) =>
			group.textContent?.includes('Aggregators & community')
		)!
		expect(community.querySelector('.stats-heat-value strong')?.textContent).toBe('5.0')
		community.querySelector('summary')!.click()
		expect(community.open).toBe(true)
		expect(value(community, 'Source opens')).toBe('12')
		expect(value(community, 'Link clicks')).toBe('1')
		expect(value(community, 'Refreshes')).toBe('1')
		expect(value(community, 'Scroll distance')).toBe('1,234')
	})

	it('searches sources without losing rows, order, or expanded details', () => {
		openStatsDialog()
		const search = dialog().querySelector<HTMLInputElement>('.stats-search')!
		const hn = dialog().querySelector<HTMLLIElement>('[data-source="hn"]')!
		hn.querySelector('details')!.open = true
		search.value = '  HACKER NEWS  '
		search.dispatchEvent(new Event('input'))
		expect(hn.hidden).toBe(false)
		expect(dialog().querySelector<HTMLLIElement>('[data-source="github"]')!.hidden).toBe(true)
		expect(dialog().querySelectorAll('.stats-source')).toHaveLength(SOURCES.length)
		search.value = 'no-source-has-this-name'
		search.dispatchEvent(new Event('input'))
		expect(dialog().querySelector('.stats-result-count')?.textContent).toBe('No matching sources.')
		search.value = ''
		search.dispatchEvent(new Event('input'))
		expect(dialog().querySelectorAll('.stats-source:not([hidden])')).toHaveLength(SOURCES.length)
		expect(hn.querySelector('details')!.open).toBe(true)
	})

	it('dismisses the dialog and avoids duplicate dialogs and labelled IDs', () => {
		openStatsDialog()
		openStatsDialog()
		expect(document.querySelectorAll('#stats-title')).toHaveLength(1)
		expect(dialog().getAttribute('closedby')).toBe('any')
		invokeClose(dialog().querySelector<HTMLButtonElement>('.done')!)
		expect(document.querySelector('.stats-sheet')).toBeNull()
		openStatsDialog()
		expect(document.querySelectorAll('#stats-title')).toHaveLength(1)
	})
})
