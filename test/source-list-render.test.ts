import { expect, it } from 'vitest'
import { setBlocklist } from '../src/settings.ts'
import { parseSources } from '../src/storage/settings-codecs.ts'
import { recordHeat } from '../src/temperature.ts'
import { HOUR } from '../src/time.ts'
import { required, requiredElement } from './required.ts'
import { groupedList, opened, picker, settings } from './source-list-fixture.ts'

it('exposes temperature and its cooling period through the checkbox description', () => {
	recordHeat('hn', 2)
	const { source } = picker(false)
	source.render(settings, 'week')
	const row = requiredElement<HTMLElement>('.src[data-id="hn"]', source.nodes[0])
	const gauge = requiredElement('.src-thermo', row)
	expect(gauge.getAttribute('aria-label')).toBe(
		'Temperature 2.0. Activity counts half as much after 1 week'
	)
	expect(row.querySelector('.check')?.getAttribute('aria-describedby')).toContain(gauge.id)
	source.render(settings, 'all')
	expect(gauge.getAttribute('aria-label')).toBe('Temperature 2.0. No cooling')
})

it('distinguishes an effective blocklist from empty or invalid legacy filters', () => {
	const { source } = picker(false)
	source.render(settings)
	const filter = requiredElement('.src-filter', source.nodes[0])
	expect(filter.classList.contains('has-filter')).toBe(false)
	setBlocklist('hn', { keywords: ['AI'], advanced: '', mode: 'dim' })
	source.render(settings)
	expect(filter.classList.contains('has-filter')).toBe(true)
	expect(filter.getAttribute('aria-label')).toBe('Hacker News has active filters')
	setBlocklist('hn', { keywords: ['AI'], advanced: '(', mode: 'dim' })
	source.render(settings)
	expect(filter.classList.contains('has-filter')).toBe(false)
	setBlocklist('hn', { keywords: [], advanced: '', mode: 'hide' })
	source.render(settings)
	expect(filter.getAttribute('aria-label')).toBe('Filters for Hacker News')
	setBlocklist('hn', { keywords: [], advanced: '', mode: 'dim', age: { min: 0, max: HOUR } })
	source.render(settings)
	expect(filter.classList.contains('has-filter')).toBe(true)
	expect(filter.getAttribute('aria-label')).toBe('Hacker News has active filters')
})

it('highlights the row while its filter dialog is open', () => {
	const { source } = picker(false)
	source.render(settings)
	const row = requiredElement<HTMLElement>('.src[data-id="hn"]', source.nodes[0])
	const other = requiredElement<HTMLElement>('.src[data-id="github"]', source.nodes[0])
	expect(row.classList.contains('is-highlighted')).toBe(false)
	requiredElement<HTMLButtonElement>('.src-filter', row).click()
	expect(opened).toHaveLength(1)
	expect(required(opened[0]).dataset.source).toBe('hn')
	expect(row.classList.contains('is-highlighted')).toBe(true)
	expect(other.classList.contains('is-highlighted')).toBe(false)
	required(opened[0]).dispatchEvent(new Event('close'))
	expect(row.classList.contains('is-highlighted')).toBe(false)
})

it('keeps new rows locked during a search and restores all drag handles on clearing', () => {
	const { source } = picker(false)
	source.render(settings.slice(0, 1))
	const handles = () => [...source.nodes[0].querySelectorAll<HTMLButtonElement>('.handle')]
	const title = required(handles()[0]).title
	expect(title).not.toBe('')
	source.search.value = 'github'
	source.search.dispatchEvent(new Event('input'))
	source.render(settings)
	expect(handles().map((button) => button.disabled)).toEqual([true, true])
	source.search.value = ''
	source.search.dispatchEvent(new Event('input'))
	expect(handles().every((button) => !button.disabled && button.title === title)).toBe(true)
})

it('keeps row nodes across re-renders so an in-flight tap survives', () => {
	const { source } = picker(false)
	source.render(settings)
	const row = source.nodes[0].querySelector<HTMLElement>('.src[data-id="hn"]')
	source.render(settings)
	expect(source.nodes[0].querySelector<HTMLElement>('.src[data-id="hn"]')).toBe(row)
})

it('updates checked state and heat on existing rows', () => {
	const { source } = picker(false)
	source.render(settings)
	source.render([
		{ id: 'hn', enabled: false },
		{ id: 'github', enabled: true },
	])
	const checks = [...source.nodes[0].querySelectorAll<HTMLInputElement>('.check')]
	expect(checks.map((check) => check.checked)).toEqual([false, true])
})

it('does not touch the DOM when a re-render keeps the same order', () => {
	const { source } = picker(false)
	source.render(settings)
	const observer = new MutationObserver(() => undefined)
	observer.observe(source.nodes[0], { childList: true })
	source.render(settings)
	expect(observer.takeRecords()).toEqual([])
	observer.disconnect()
})

it('keeps focus on an existing source when another becomes available before it', () => {
	const { source } = picker(false)
	document.body.append(...source.nodes)
	source.render(settings)
	const check = requiredElement<HTMLInputElement>('.src[data-id="github"] .check', source.nodes[0])
	check.focus()
	source.render([{ id: 'devto', enabled: false }, ...settings])
	expect(document.activeElement).toBe(check)
	expect(source.read().map(({ id }) => id)).toEqual(['devto', 'hn', 'github'])
})

it('drops rows that leave the list and appends new ones', () => {
	const { source } = picker(false)
	source.render(settings)
	source.render([
		{ id: 'github', enabled: false },
		{ id: 'devto', enabled: false },
	])
	const ids = [...source.nodes[0].querySelectorAll<HTMLElement>('.src')].map((r) => r.dataset.id)
	expect(ids).toEqual(['github', 'devto'])
})

it('renders a flat list in the given order without headers', () => {
	const { source } = groupedList(false)
	expect(source.nodes[0].querySelectorAll('.src-group')).toHaveLength(0)
	const ids = [...source.nodes[0].querySelectorAll<HTMLElement>('.src')].map(
		(row) => row.dataset.id
	)
	expect(ids).toEqual(['hn', 'github'])
})

it('marks each flat row with its group color dot', () => {
	const { source } = groupedList(false)
	const row = source.nodes[0].querySelector<HTMLElement>('.src[data-id="hn"]')
	expect(row?.querySelector('.src-dot')).not.toBeNull()
	expect(row?.style.getPropertyValue('--group-color')).not.toBe('')
})

it('colors the group headers in the grouped list', () => {
	const { source } = groupedList()
	const header = source.nodes[0].querySelector<HTMLElement>('.src-group')
	expect(header?.querySelector('.src-dot')).not.toBeNull()
	expect(header?.style.getPropertyValue('--group-color')).not.toBe('')
})

it('renders a header per non-empty group in catalog order', () => {
	const { source } = groupedList()
	const headers = [...source.nodes[0].querySelectorAll<HTMLElement>('.src-group')]
	expect(headers.map((h) => h.dataset.group)).toEqual(['aggregators'])
	expect(headers[0]?.textContent).toContain('News aggregators and communities')
})

it('lets readers select the five ComputerBase feeds independently after an upgrade', () => {
	const { source } = groupedList(false)
	source.render(parseSources('computerbase.-github'))
	source.search.value = 'computerbase'
	source.search.dispatchEvent(new Event('input'))
	const ids = [
		'computerbase',
		'computerbasetests',
		'computerbasedownloads',
		'computerbaseforum',
		'computerbasesmartphones',
	]
	expect(source.visible().map((entry) => entry.id)).toEqual(ids)
	const enabled = () =>
		source
			.read()
			.filter((entry) => entry.enabled)
			.map((entry) => entry.id)
	expect(enabled()).toEqual(['computerbase'])
	for (const id of ids.slice(1)) {
		requiredElement<HTMLInputElement>(`.src[data-id="${id}"] .check`, source.nodes[0]).click()
	}
	expect(enabled()).toEqual(ids)
	requiredElement<HTMLInputElement>('.src[data-id="computerbase"] .check', source.nodes[0]).click()
	expect(enabled()).toEqual(ids.slice(1))
})
