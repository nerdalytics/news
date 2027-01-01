import { expect, it, vi } from 'vitest'
import { temperature } from '../src/temperature.ts'
import { requiredElement } from './required.ts'
import { groupedList, picker, settings } from './source-list-fixture.ts'

it('fuzzy filters rows and hides empty group headers', () => {
	const { source } = groupedList()
	source.search.value = 'gthb'
	source.search.dispatchEvent(new Event('input', { bubbles: true }))
	const visible = [...source.nodes[0].querySelectorAll<HTMLElement>('.src')].filter(
		(row) => !row.hidden
	)
	expect(visible.map((row) => row.dataset.id)).toEqual(['github'])
	const headers = [...source.nodes[0].querySelectorAll<HTMLElement>('.src-group')]
	expect(headers.map((h) => h.hidden)).toEqual([false])
})

it.each([
	'gt',
	'gth',
	'gh',
	'githbu',
	'githib',
	'githhub',
	'git-hub',
	'starred repos',
	'reops starrd',
	'starrd reops',
])('finds the same source by typo, punctuation or description with %s', (query) => {
	const { source } = groupedList()
	source.search.value = query
	source.search.dispatchEvent(new Event('input'))
	expect(source.visible().map((entry) => entry.id)).toEqual(['github'])
})

it.each(['hckrnws', 'HackerNews', 'news'])('finds Hacker News with %s', (query) => {
	const { source } = groupedList()
	source.search.value = query
	source.search.dispatchEvent(new Event('input'))
	expect(source.visible().map((entry) => entry.id)).toEqual(['hn'])
})

it('requires every search term and treats short terms literally', () => {
	const { source } = groupedList(false)
	for (const query of ['hacker starred', 'hn github', 'hx', '!!!']) {
		source.search.value = query
		source.search.dispatchEvent(new Event('input'))
		expect(source.visible()).toEqual([])
		expect(source.bulk.disabled).toBe(true)
	}
})

it('shows everything again when the query clears', () => {
	const { source } = groupedList()
	source.search.value = 'gthb'
	source.search.dispatchEvent(new Event('input', { bubbles: true }))
	source.search.value = ''
	source.search.dispatchEvent(new Event('input', { bubbles: true }))
	const hidden = [...source.nodes[0].querySelectorAll<HTMLElement>('.src')].filter(
		(row) => row.hidden
	)
	expect(hidden).toEqual([])
})

it.each([true, false])(
	'keeps the suggestion link available when filtering (grouped %s)',
	(grouped) => {
		const { source, onChange } = groupedList(grouped)
		document.body.append(...source.nodes)
		const link = requiredElement<HTMLAnchorElement>('a.source-suggestion')
		expect(link.textContent).toContain('Suggest a source on GitHub')
		expect(link.target).toBe('_blank')
		expect(link.relList.contains('noreferrer')).toBe(true)
		source.search.value = 'private search'
		source.search.dispatchEvent(new Event('input'))
		expect(source.visible()).toHaveLength(0)
		expect(link.closest('[hidden]')).toBeNull()
		expect(link.href).toBe(
			`https://github.com/${__REPOSITORY__}/issues/new?template=source-suggestion.yml`
		)
		source.render(settings)
		expect(document.querySelectorAll('a.source-suggestion')).toHaveLength(1)
		expect(source.read()).toEqual(settings)
		expect(onChange).not.toHaveBeenCalled()
	}
)

it('explains an empty search and clears the message when results return', () => {
	const { source } = groupedList()
	const empty = source.nodes[1]
	expect(empty.hidden).toBe(true)
	source.search.value = 'no-matching-source'
	source.search.dispatchEvent(new Event('input', { bubbles: true }))
	expect(empty.hidden).toBe(false)
	expect(empty.textContent).toContain('No sources match.')
	source.search.value = ''
	source.search.dispatchEvent(new Event('input', { bubbles: true }))
	expect(empty.hidden).toBe(true)
})

it('keeps the original order when arrow keys are used during a search', () => {
	const { onChange, source } = groupedList(false)
	source.search.value = 'hn'
	source.search.dispatchEvent(new Event('input', { bubbles: true }))
	const handle = requiredElement<HTMLButtonElement>('.handle', source.nodes[0])
	expect(handle.disabled).toBe(true)
	const explanation = requiredElement<HTMLElement>('.src-search-note', source.searchWrap)
	expect(explanation.hidden).toBe(false)
	expect(explanation.textContent).toContain('Clear the search to drag sources.')
	handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
	expect(source.read().map(({ id }) => id)).toEqual(['hn', 'github'])
	expect(onChange).not.toHaveBeenCalled()
	source.search.value = ''
	source.search.dispatchEvent(new Event('input', { bubbles: true }))
	expect(handle.disabled).toBe(false)
	expect(explanation.hidden).toBe(true)
})

it('reads heat once per render and persists bulk changes together', () => {
	const { source } = picker(false)
	const reads = vi.spyOn(Storage.prototype, 'getItem')
	const writes = vi.spyOn(Storage.prototype, 'setItem')
	try {
		source.render([...settings, { id: 'devto', enabled: false }])
		const key = 'thenews:heat:v1'
		expect(reads.mock.calls.filter(([name]) => name === key)).toHaveLength(1)
		source.setAll(true)
		source.setAll(true)
		expect(writes.mock.calls.filter(([name]) => name === key)).toHaveLength(1)
		expect(temperature('hn', 'all')).toBe(0)
		expect(temperature('github', 'all')).toBe(1)
		expect(temperature('devto', 'all')).toBe(1)
	} finally {
		reads.mockRestore()
		writes.mockRestore()
	}
})

it('setAll enables every row and reports once', () => {
	const { onChange, source } = groupedList()
	source.setAll(true)
	const checks = [...source.nodes[0].querySelectorAll<HTMLInputElement>('.check')]
	expect(checks.map((check) => check.checked)).toEqual([true, true])
	expect(onChange).toHaveBeenCalledTimes(1)
})

it('combines multiple languages with name search, keeps filters across refresh and restores handles', () => {
	const { source: pickerList, onChange } = picker(true)
	const sources = [
		...settings,
		{ id: 'graffica', enabled: false },
		{ id: 'netzpolitik', enabled: true },
		{ id: 'itconnect', enabled: false },
	]
	pickerList.render(sources)
	const [rows, empty] = pickerList.nodes
	const filter = requiredElement<HTMLDetailsElement>(
		'details.language-filter',
		pickerList.searchWrap
	)
	const toggle = (code: string) =>
		requiredElement<HTMLButtonElement>(`button[value="${code}"]`, filter).click()
	const search = (term: string) => {
		pickerList.search.value = term
		pickerList.search.dispatchEvent(new Event('input'))
	}
	const ids = () => pickerList.visible().map((s) => s.id)
	expect(filter.open).toBe(false)
	toggle('fr')
	toggle('es')
	expect(filter.querySelector('summary')?.textContent).toContain('Français, Español')
	expect(ids()).toEqual(['itconnect', 'graffica'])
	expect(rows.querySelectorAll('.src-group:not([hidden])')).toHaveLength(2)
	expect(rows.querySelector('.handle:enabled')).toBeNull()
	search('graf')
	expect(ids()).toEqual(['graffica'])
	toggle('es')
	expect(ids()).toEqual([])
	expect(empty.hidden).toBe(false)
	expect(pickerList.bulk.disabled).toBe(true)
	search('')
	pickerList.render([...sources, { id: 'zataz', enabled: false }])
	expect(ids()).toEqual(['itconnect', 'zataz'])
	toggle('')
	expect(ids()).toHaveLength(6)
	expect(rows.querySelector('.handle:disabled')).toBeNull()
	expect(
		pickerList
			.read()
			.filter((s) => s.enabled)
			.map((s) => s.id)
	).toEqual(['hn', 'netzpolitik'])
	expect(onChange).not.toHaveBeenCalled()
})
