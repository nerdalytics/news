import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseSources, setBlocklist, updateSettings } from '../src/settings.ts'
import { recordHeat, temperature } from '../src/temperature.ts'
import { HOUR } from '../src/time.ts'
import { createSourceList } from '../src/ui/source-list.ts'

const { opened } = vi.hoisted(() => ({ opened: [] as HTMLDialogElement[] }))

vi.mock('../src/ui/blocklist-dialog.ts', () => ({
	openBlocklistDialog: (id: string) => {
		const dialog = document.createElement('dialog')
		dialog.dataset.source = id
		opened.push(dialog)
		return dialog
	},
}))

afterEach(() => {
	document.body.replaceChildren()
	opened.length = 0
})

beforeEach(() => {
	localStorage.clear()
	updateSettings({ blocklists: {} })
})

function list() {
	return createSourceList({
		grouped: false,
		scroller: document.createElement('div'),
		onChange: () => {},
	})
}

const settings = [
	{ id: 'hn', enabled: true },
	{ id: 'github', enabled: false },
]

describe('source list reconcile', () => {
	it('exposes temperature and its cooling period through the checkbox description', () => {
		recordHeat('hn', 2)
		const source = list()
		source.render(settings, 'week')
		const row = source.nodes[0].querySelector<HTMLElement>('.src[data-id="hn"]')!
		const gauge = row.querySelector('.src-thermo')!
		expect(gauge.getAttribute('aria-label')).toBe(
			'Temperature 2.0. Activity counts half as much after 1 week'
		)
		expect(row.querySelector('.check')?.getAttribute('aria-describedby')).toContain(gauge.id)
		source.render(settings, 'all')
		expect(gauge.getAttribute('aria-label')).toBe('Temperature 2.0. No cooling')
	})

	it('distinguishes an effective blocklist from empty or invalid legacy filters', () => {
		const source = list()
		source.render(settings)
		const filter = source.nodes[0].querySelector('.src-filter')!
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
		const source = list()
		source.render(settings)
		const row = source.nodes[0].querySelector<HTMLElement>('.src[data-id="hn"]')!
		const other = source.nodes[0].querySelector<HTMLElement>('.src[data-id="github"]')!
		expect(row.classList.contains('is-highlighted')).toBe(false)
		row.querySelector<HTMLButtonElement>('.src-filter')!.click()
		expect(opened).toHaveLength(1)
		expect(opened[0]!.dataset.source).toBe('hn')
		expect(row.classList.contains('is-highlighted')).toBe(true)
		expect(other.classList.contains('is-highlighted')).toBe(false)
		opened[0]!.dispatchEvent(new Event('close'))
		expect(row.classList.contains('is-highlighted')).toBe(false)
	})

	it('keeps new rows locked during a search and restores all drag handles on clearing', () => {
		const source = list()
		source.render(settings.slice(0, 1))
		const handles = () => [...source.nodes[0].querySelectorAll<HTMLButtonElement>('.handle')]
		const title = handles()[0]!.title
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
		const source = list()
		source.render(settings)
		const row = source.nodes[0].querySelector<HTMLElement>('.src[data-id="hn"]')
		source.render(settings)
		expect(source.nodes[0].querySelector<HTMLElement>('.src[data-id="hn"]')).toBe(row)
	})

	it('updates checked state and heat on existing rows', () => {
		const source = list()
		source.render(settings)
		source.render([
			{ id: 'hn', enabled: false },
			{ id: 'github', enabled: true },
		])
		const checks = [...source.nodes[0].querySelectorAll<HTMLInputElement>('.check')]
		expect(checks.map((check) => check.checked)).toEqual([false, true])
	})

	it('does not touch the DOM when a re-render keeps the same order', () => {
		const source = list()
		source.render(settings)
		const observer = new MutationObserver(() => {})
		observer.observe(source.nodes[0], { childList: true })
		source.render(settings)
		expect(observer.takeRecords()).toEqual([])
		observer.disconnect()
	})

	it('keeps focus on an existing source when another becomes available before it', () => {
		const source = list()
		document.body.append(...source.nodes)
		source.render(settings)
		const check = source.nodes[0].querySelector<HTMLInputElement>('.src[data-id="github"] .check')!
		check.focus()
		source.render([{ id: 'devto', enabled: false }, ...settings])
		expect(document.activeElement).toBe(check)
		expect(source.read().map(({ id }) => id)).toEqual(['devto', 'hn', 'github'])
	})

	it('drops rows that leave the list and appends new ones', () => {
		const source = list()
		source.render(settings)
		source.render([
			{ id: 'github', enabled: false },
			{ id: 'devto', enabled: false },
		])
		const ids = [...source.nodes[0].querySelectorAll<HTMLElement>('.src')].map((r) => r.dataset.id)
		expect(ids).toEqual(['github', 'devto'])
	})
})

describe('row tap toggle', () => {
	function tracked() {
		const onChange = vi.fn()
		const onEnable = vi.fn()
		const source = createSourceList({
			grouped: false,
			scroller: document.createElement('div'),
			onChange,
			onEnable,
		})
		source.render(settings)
		document.body.append(...source.nodes)
		return { onChange, onEnable, source }
	}

	function pointer(node: Element, type: string, x: number, y: number): void {
		node.dispatchEvent(
			new PointerEvent(type, {
				clientX: x,
				clientY: y,
				pointerId: 1,
				isPrimary: true,
				bubbles: true,
			})
		)
	}

	const checked = (source: ReturnType<typeof tracked>['source']): boolean | undefined =>
		source.nodes[0].querySelector<HTMLInputElement>('.src[data-id="hn"] .check')?.checked

	it('uses native checkbox activation and selects only when checked', () => {
		const { onChange, onEnable, source } = tracked()
		const check = source.nodes[0].querySelector<HTMLInputElement>('.src[data-id="github"] .check')!
		check.click()
		expect(check.checked).toBe(true)
		expect(onChange).toHaveBeenCalledTimes(1)
		expect(onEnable.mock.calls).toEqual([['github']])
		check.click()
		expect(check.checked).toBe(false)
		expect(onChange).toHaveBeenCalledTimes(2)
		expect(onEnable).toHaveBeenCalledTimes(1)
	})

	it('toggles once on a clean pointer tap', () => {
		const { onChange, source } = tracked()
		const row = source.nodes[0].querySelector<HTMLElement>('.src[data-id="hn"]')
		const name = row?.querySelector('.src-name') as Element
		pointer(name, 'pointerdown', 10, 10)
		pointer(name, 'pointerup', 10, 10)
		expect(checked(source)).toBe(false)
		expect(onChange).toHaveBeenCalledTimes(1)
	})

	it('does not toggle when the pointer moved past the slop', () => {
		const { onChange, source } = tracked()
		const name = source.nodes[0].querySelector('.src[data-id="hn"] .src-name') as Element
		pointer(name, 'pointerdown', 10, 10)
		pointer(name, 'pointermove', 40, 10)
		pointer(name, 'pointerup', 40, 10)
		expect(checked(source)).toBe(true)
		expect(onChange).not.toHaveBeenCalled()
	})

	it('toggles once when iOS cancels an unmoved tap', () => {
		const { onChange, source } = tracked()
		const name = source.nodes[0].querySelector('.src[data-id="hn"] .src-name') as Element
		pointer(name, 'pointerdown', 10, 10)
		pointer(name, 'pointercancel', 10, 10)
		pointer(name, 'pointerup', 10, 10)
		expect(checked(source)).toBe(false)
		expect(onChange).toHaveBeenCalledTimes(1)
	})

	it('does not toggle a canceled pointer that moved', () => {
		const { onChange, source } = tracked()
		const name = source.nodes[0].querySelector('.src[data-id="hn"] .src-name') as Element
		pointer(name, 'pointerdown', 10, 10)
		pointer(name, 'pointermove', 40, 10)
		pointer(name, 'pointercancel', 40, 10)
		expect(checked(source)).toBe(true)
		expect(onChange).not.toHaveBeenCalled()
	})

	it('does not double toggle when the synthesized click arrives', () => {
		const { onChange, source } = tracked()
		const name = source.nodes[0].querySelector('.src[data-id="hn"] .src-name') as Element
		pointer(name, 'pointerdown', 10, 10)
		pointer(name, 'pointerup', 10, 10)
		name.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true, cancelable: true }))
		expect(checked(source)).toBe(false)
		expect(onChange).toHaveBeenCalledTimes(1)
	})

	it('toggles on keyboard activation', () => {
		const { onChange, source } = tracked()
		const check = source.nodes[0].querySelector<HTMLInputElement>('.src[data-id="hn"] .check')
		check?.dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true, cancelable: true }))
		expect(checked(source)).toBe(false)
		expect(onChange).toHaveBeenCalledTimes(1)
	})

	it('leaves reorder handle taps alone', () => {
		const { onChange, source } = tracked()
		const handle = source.nodes[0].querySelector('.src[data-id="hn"] .handle') as Element
		pointer(handle, 'pointerdown', 10, 10)
		pointer(handle, 'pointerup', 10, 10)
		expect(checked(source)).toBe(true)
		expect(onChange).not.toHaveBeenCalled()
	})

	it('does not toggle or start a reorder from the blocklist button', () => {
		const { onChange, source } = tracked()
		const filter = source.nodes[0].querySelector('.src[data-id="hn"] .src-filter') as Element
		pointer(filter, 'pointerdown', 10, 10)
		pointer(filter, 'pointermove', 10, 15)
		pointer(filter, 'pointerup', 10, 15)
		filter.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
		expect(source.nodes[0].classList.contains('is-sorting')).toBe(false)
		expect(checked(source)).toBe(true)
		expect(source.read().map(({ id }) => id)).toEqual(['hn', 'github'])
		expect(onChange).not.toHaveBeenCalled()
	})
})

describe('grouped and searchable list', () => {
	function tracked(grouped = true) {
		const onChange = vi.fn()
		const source = createSourceList({
			grouped,
			scroller: document.createElement('div'),
			onChange,
		})
		source.render(settings)
		return { onChange, source }
	}

	it('renders a flat list in the given order without headers', () => {
		const { source } = tracked(false)
		expect(source.nodes[0].querySelectorAll('.src-group')).toHaveLength(0)
		const ids = [...source.nodes[0].querySelectorAll<HTMLElement>('.src')].map(
			(row) => row.dataset.id
		)
		expect(ids).toEqual(['hn', 'github'])
	})

	it('marks each flat row with its group color dot', () => {
		const { source } = tracked(false)
		const row = source.nodes[0].querySelector<HTMLElement>('.src[data-id="hn"]')
		expect(row?.querySelector('.src-dot')).not.toBeNull()
		expect(row?.style.getPropertyValue('--group-color')).not.toBe('')
	})

	it('colors the group headers in the grouped list', () => {
		const { source } = tracked()
		const header = source.nodes[0].querySelector<HTMLElement>('.src-group')
		expect(header?.querySelector('.src-dot')).not.toBeNull()
		expect(header?.style.getPropertyValue('--group-color')).not.toBe('')
	})

	it('renders a header per non-empty group in catalog order', () => {
		const { source } = tracked()
		const headers = [...source.nodes[0].querySelectorAll<HTMLElement>('.src-group')]
		expect(headers.map((h) => h.dataset.group)).toEqual(['aggregators'])
		expect(headers[0]?.textContent).toContain('News aggregators and communities')
	})

	it('lets readers select the five ComputerBase feeds independently after an upgrade', () => {
		const { source } = tracked(false)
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
			source.nodes[0].querySelector<HTMLInputElement>(`.src[data-id="${id}"] .check`)!.click()
		}
		expect(enabled()).toEqual(ids)
		source.nodes[0].querySelector<HTMLInputElement>('.src[data-id="computerbase"] .check')!.click()
		expect(enabled()).toEqual(ids.slice(1))
	})

	it('fuzzy filters rows and hides empty group headers', () => {
		const { source } = tracked()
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
		const { source } = tracked()
		source.search.value = query
		source.search.dispatchEvent(new Event('input'))
		expect(source.visible().map((entry) => entry.id)).toEqual(['github'])
	})

	it.each(['hckrnws', 'HackerNews', 'news'])('finds Hacker News with %s', (query) => {
		const { source } = tracked()
		source.search.value = query
		source.search.dispatchEvent(new Event('input'))
		expect(source.visible().map((entry) => entry.id)).toEqual(['hn'])
	})

	it('requires every search term and treats short terms literally', () => {
		const { source } = tracked(false)
		for (const query of ['hacker starred', 'hn github', 'hx', '!!!']) {
			source.search.value = query
			source.search.dispatchEvent(new Event('input'))
			expect(source.visible()).toEqual([])
			expect(source.bulk.disabled).toBe(true)
		}
	})

	it('shows everything again when the query clears', () => {
		const { source } = tracked()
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
			const { source, onChange } = tracked(grouped)
			document.body.append(...source.nodes)
			const link = document.querySelector<HTMLAnchorElement>('a.source-suggestion')!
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
		const { source } = tracked()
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
		const { onChange, source } = tracked(false)
		source.search.value = 'hn'
		source.search.dispatchEvent(new Event('input', { bubbles: true }))
		const handle = source.nodes[0].querySelector<HTMLButtonElement>('.handle')!
		expect(handle.disabled).toBe(true)
		const explanation = source.searchWrap.querySelector<HTMLElement>('.src-search-note')!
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
		const source = list()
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
		const { onChange, source } = tracked()
		source.setAll(true)
		const checks = [...source.nodes[0].querySelectorAll<HTMLInputElement>('.check')]
		expect(checks.map((check) => check.checked)).toEqual([true, true])
		expect(onChange).toHaveBeenCalledTimes(1)
	})
})

it('combines multiple languages with name search, keeps filters across refresh and restores handles', () => {
	const onChange = vi.fn()
	const picker = createSourceList({
		grouped: true,
		scroller: document.createElement('div'),
		onChange,
	})
	const sources = [
		...settings,
		{ id: 'graffica', enabled: false },
		{ id: 'netzpolitik', enabled: true },
		{ id: 'itconnect', enabled: false },
	]
	picker.render(sources)
	const [rows, empty] = picker.nodes
	const filter = picker.searchWrap.querySelector<HTMLDetailsElement>('details.language-filter')!
	const toggle = (code: string) =>
		filter.querySelector<HTMLButtonElement>(`button[value="${code}"]`)!.click()
	const search = (term: string) => {
		picker.search.value = term
		picker.search.dispatchEvent(new Event('input'))
	}
	const ids = () => picker.visible().map((s) => s.id)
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
	expect(picker.bulk.disabled).toBe(true)
	search('')
	picker.render([...sources, { id: 'zataz', enabled: false }])
	expect(ids()).toEqual(['itconnect', 'zataz'])
	toggle('')
	expect(ids()).toHaveLength(6)
	expect(rows.querySelector('.handle:disabled')).toBeNull()
	expect(
		picker
			.read()
			.filter((s) => s.enabled)
			.map((s) => s.id)
	).toEqual(['hn', 'netzpolitik'])
	expect(onChange).not.toHaveBeenCalled()
})
