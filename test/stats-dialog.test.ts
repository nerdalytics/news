import { expect, it } from 'vitest'
import { hiddenCount, hide } from '../src/hidden.ts'
import { markRead } from '../src/reading/read-links.ts'
import { updateSettings } from '../src/settings.ts'
import { SOURCES } from '../src/sources/index.ts'
import { GROUPS } from '../src/sources/types.ts'
import { record, recordClick, recordOpen, recordRefresh, recordScroll } from '../src/stats.ts'
import { recordHeat } from '../src/temperature.ts'
import { openStatsDialog } from '../src/ui/stats-dialog.ts'
import { invokeClose } from './dialog-command.ts'
import { required, requiredElement } from './required.ts'
import { DAY, dialog, NOW, READ_URL } from './stats-fixture.ts'

function metric(root: ParentNode, label: string): HTMLElement {
	return required(
		[...root.querySelectorAll<HTMLElement>('.stats-metric')].find(
			(card) => card.querySelector('dt')?.textContent === label
		)
	)
}

function value(root: ParentNode, label: string): string | null {
	return requiredElement('.stats-value', metric(root, label)).textContent
}

function period(label: string): HTMLButtonElement {
	return required(
		[...dialog().querySelectorAll<HTMLButtonElement>('.stats-period')].find(
			(button) => button.getAttribute('aria-label') === label
		)
	)
}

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
	const activity = requiredElement('.stats-period-content', dialog())
	expect(
		[...dialog().querySelectorAll('.stats-period')].map((button) => button.textContent)
	).toEqual(['Today', 'Week', 'Month', 'Year', 'Total'])
	expect(period('This week').getAttribute('aria-pressed')).toBe('true')
	expect(value(activity, 'Source opens')).toBe('3')
	expect(metric(activity, 'Source opens').querySelector('.stats-note')?.textContent).toBe(
		'0.6 per day'
	)
	expect(value(activity, 'Link clicks')).toBe('1')
	expect(value(activity, 'Refreshes')).toBe('1')
	expect(value(activity, 'Scroll distance')).toBe('12,346')
	period('Today').click()
	expect(value(activity, 'Source opens')).toBe('2')
	expect(metric(activity, 'Source opens').querySelector('.stats-note')?.textContent).toBe(
		'2.0 per day'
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
	const library = requiredElement('.stats-library', dialog())
	requiredElement('summary', library).click()
	expect(value(library, 'Hidden articles')).toBe('1')
	expect(value(library, 'Blocked domains')).toBe('1')
	expect(value(library, 'Favorite domains')).toBe('2')
	expect(value(library, 'Links marked as read')).toBe('1')
	expect(library.textContent).toContain('TheNews saves up to 500 links.')
	requiredElement<HTMLButtonElement>('.stats-restore', library).click()
	expect(hiddenCount()).toBe(0)
	expect(value(library, 'Hidden articles')).toBe('0')
	expect(library.querySelector('.stats-restore')).toBeNull()
	expect(document.activeElement).toBe(library.querySelector('.stats-hidden'))
})

it('makes saved domains recoverable and updates counts when the manager closes', () => {
	updateSettings({ blocked: ['blocked.example'], favorites: ['favorite.example'] })
	openStatsDialog()
	const library = requiredElement<HTMLDetailsElement>('.stats-library', dialog())
	expect(library.open).toBe(false)
	requiredElement('summary', library).click()
	for (const [kind, label] of [
		['blocked', 'Blocked domains'],
		['favorites', 'Favorite domains'],
	]) {
		requiredElement<HTMLButtonElement>(`[data-kind="${kind}"]`, library).click()
		const manager = requiredElement<HTMLDialogElement>('.domain-list-sheet')
		requiredElement<HTMLButtonElement>('.domain-list-remove', manager).click()
		invokeClose(requiredElement<HTMLButtonElement>('.done', manager))
		expect(value(library, required(label))).toBe('0')
		expect(dialog().open).toBe(true)
	}
})

it('explains empty activity and keeps every breakdown available in disclosures', () => {
	openStatsDialog()
	expect(dialog().querySelector('.stats-empty')?.textContent).toContain(
		'No activity in this period.'
	)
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
	expect(required(rows[0]).querySelector('.stats-heat-value strong')?.textContent).toBe('3.5')
	const details = requiredElement('details', required(rows[0]))
	expect(details.open).toBe(false)
	requiredElement('summary', details).click()
	expect(details.open).toBe(true)
	expect(value(details, 'Source opens')).toBe('17')
	expect(value(details, 'Link clicks')).toBe('1')
	expect(value(details, 'Refreshes')).toBe('1')
	expect(value(details, 'Scroll distance')).toBe('98,765')
	expect(details.textContent).toContain('Update interval multiplier ×1.0')
	expect(dialog().querySelector('[data-source="cisakev"]')?.textContent).toContain(
		'Update interval multiplier ×12.0'
	)
	expect(dialog().textContent).toContain('an action counts half as much after 7 days')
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
	const community = required(
		groups.find((group) => group.textContent?.includes('News aggregators and communities'))
	)
	expect(community.querySelector('.stats-heat-value strong')?.textContent).toBe('5.0')
	requiredElement('summary', community).click()
	expect(community.open).toBe(true)
	expect(value(community, 'Source opens')).toBe('12')
	expect(value(community, 'Link clicks')).toBe('1')
	expect(value(community, 'Refreshes')).toBe('1')
	expect(value(community, 'Scroll distance')).toBe('1,234')
})

it('searches sources without losing rows, order, or expanded details', () => {
	openStatsDialog()
	const search = requiredElement<HTMLInputElement>('.stats-search', dialog())
	const hn = requiredElement<HTMLLIElement>('[data-source="hn"]', dialog())
	requiredElement('details', hn).open = true
	search.value = '  HACKER NEWS  '
	search.dispatchEvent(new Event('input'))
	expect(hn.hidden).toBe(false)
	expect(requiredElement<HTMLLIElement>('[data-source="github"]', dialog()).hidden).toBe(true)
	expect(dialog().querySelectorAll('.stats-source')).toHaveLength(SOURCES.length)
	search.value = 'no-source-has-this-name'
	search.dispatchEvent(new Event('input'))
	expect(dialog().querySelector('.stats-result-count')?.textContent).toBe(
		'No sources match your search.'
	)
	search.value = ''
	search.dispatchEvent(new Event('input'))
	expect(dialog().querySelectorAll('.stats-source:not([hidden])')).toHaveLength(SOURCES.length)
	expect(requiredElement('details', hn).open).toBe(true)
})

it('dismisses the dialog and avoids duplicate dialogs and labelled IDs', () => {
	openStatsDialog()
	openStatsDialog()
	expect(document.querySelectorAll('#stats-title')).toHaveLength(1)
	expect(dialog().getAttribute('closedby')).toBe('any')
	invokeClose(requiredElement<HTMLButtonElement>('.done', dialog()))
	expect(document.querySelector('.stats-sheet')).toBeNull()
	openStatsDialog()
	expect(document.querySelectorAll('#stats-title')).toHaveLength(1)
})
