import { compileBlocklist } from '../blocklist.ts'
import { decimal, m, message } from '../i18n/index.ts'
import { getBlocklist, type SourceSetting } from '../settings.ts'
import { sourceSearch } from '../source-search.ts'
import { sourceById } from '../sources/index.ts'
import { GROUPS, type GroupId, groupColor, LANGUAGES, type SourceMeta } from '../sources/types.ts'
import {
	HEAT,
	recordHeat,
	recordHeatFor,
	temperatures,
	WINDOW_LABELS,
	type Window,
} from '../temperature.ts'
import { MAX_SEARCH_LENGTH } from '../validation.ts'
import { openBlocklistDialog } from './blocklist-dialog.ts'
import { el, icon, mountBadgeIcon } from './dom.ts'
import { SLOP_PX } from './gestures.ts'
import { createLanguageFilter } from './language-filter.ts'
import { enableReorder } from './reorder.ts'
import { sourceArtwork } from './source-artwork.ts'
import { sourceSuggestion } from './source-suggestion.ts'
import { thermo } from './thermo.ts'

interface SourceListOptions {
	grouped: boolean
	scroller: HTMLElement
	artworkRoot?: HTMLElement
	onChange: (sources: SourceSetting[]) => void
	onFilter?: (filtered: boolean, count: number) => void
	onEnable?: (id: string) => void
	refresh?: () => void
	onActive?: (id: string | null) => void
}

export interface SourceList {
	artwork: ReturnType<typeof sourceArtwork>
	nodes: [HTMLUListElement, HTMLElement, HTMLElement, HTMLAnchorElement]
	search: HTMLInputElement
	searchWrap: HTMLElement
	languageFilter: HTMLDetailsElement
	bulk: HTMLButtonElement
	visible(): SourceSetting[]
	setAll(enabled: boolean): void
	render(sources: readonly SourceSetting[], window?: Window): void
	read(): SourceSetting[]
}

let listSequence = 0

function updateFilter(button: HTMLButtonElement, source: SourceMeta): void {
	const blocklist = getBlocklist(source.id)
	const active =
		blocklist.age !== undefined || compileBlocklist(blocklist.keywords, blocklist.advanced) !== null
	button.classList.toggle('has-filter', active)
	button.setAttribute(
		'aria-label',
		message(active ? m.blocklist.active : m.blocklist.forSource, { name: source.name })
	)
	button.title = active ? m.blocklist.edit : m.blocklist.set
}

function describe(source: SourceMeta): string {
	const method = source.fetch === 'browser' ? m.filters.browser : source.fetch.toUpperCase()
	const marks = source.comments ? [m.filters.comments, method] : [method]
	return `${LANGUAGES[source.language]} · ${source.tagline} · ${marks.join(' · ')}`
}

function renderRow(
	source: SourceMeta,
	enabled: boolean,
	grouped: boolean,
	prefix: string
): HTMLLIElement {
	const row = el('li', 'src')
	row.dataset.id = source.id
	row.dataset.group = source.group
	row.style.setProperty('--group-color', groupColor(source.group))

	const main = el('div', 'src-main')
	const check = el('input', 'check')
	check.type = 'checkbox'
	check.checked = enabled
	check.setAttribute('aria-label', source.name)
	const badge = el('span', 'badge', source.mark)
	badge.style.setProperty('--badge-bg', source.badge[0])
	badge.style.setProperty('--badge-fg', source.badge[1])
	const name = el('span', 'src-name')
	if (!grouped) name.append(el('span', 'src-dot'))
	name.append(source.name)
	const text = el('span', 'src-text')
	const description = el('span', 'src-tag', describe(source))
	description.id = `${prefix}-${source.id}-description`
	text.append(name, description)
	const gauge = el('span', 'src-thermo')
	gauge.id = `${prefix}-${source.id}-temperature`
	gauge.setAttribute('role', 'img')
	check.setAttribute('aria-describedby', `${description.id} ${gauge.id}`)
	main.append(check, badge, text, gauge)

	const filter = el('button', 'src-filter')
	filter.type = 'button'
	filter.setAttribute('aria-haspopup', 'dialog')
	filter.addEventListener('click', () => {
		const dialog = openBlocklistDialog(source.id)
		row.classList.add('is-highlighted')
		dialog.addEventListener(
			'close',
			() => {
				row.classList.remove('is-highlighted')
				updateFilter(filter, source)
			},
			{ once: true }
		)
	})

	const handle = el('button', 'handle')
	handle.type = 'button'
	handle.title = m.filters.drag
	handle.setAttribute('aria-label', message(m.filters.move, { name: source.name }))

	row.append(main, filter, handle)
	return row
}

export function createSourceList(options: SourceListOptions): SourceList {
	const artwork = sourceArtwork(options.artworkRoot)
	const prefix = `source-list-${++listSequence}`
	const list = el('ul', 'src-list')
	list.classList.toggle('is-grouped', options.grouped)
	const live = el('p', 'visually-hidden')
	live.setAttribute('aria-live', 'polite')
	const empty = el('p', 'src-empty')
	empty.setAttribute('role', 'status')
	empty.hidden = true
	const headers = new Map<GroupId, HTMLElement>()
	let pendingRefresh = false

	const rowsOf = (): HTMLElement[] =>
		(Array.from(list.children) as HTMLElement[]).filter(
			(child) => child.tagName === 'LI' && !child.classList.contains('src-group')
		)

	const searchWrap = el('search', 'src-search-wrap')
	const searchLabel = el('label', 'visually-hidden', m.common.search)
	searchLabel.htmlFor = `${prefix}-search`
	const search = el('input', 'src-search')
	search.id = searchLabel.htmlFor
	search.type = 'search'
	search.maxLength = MAX_SEARCH_LENGTH
	search.placeholder = m.common.search
	search.setAttribute('autocomplete', 'off')
	search.setAttribute('autocorrect', 'off')
	search.setAttribute('autocapitalize', 'none')
	search.setAttribute('spellcheck', 'false')
	search.setAttribute('enterkeyhint', 'search')
	const searchNote = el('p', 'src-search-note')
	searchNote.id = `${prefix}-search-note`
	searchNote.setAttribute('role', 'status')
	searchNote.hidden = true
	search.setAttribute('aria-describedby', searchNote.id)
	const languages = createLanguageFilter(() => applyFilter())
	searchWrap.append(searchLabel, search, languages.element, searchNote)
	const bulk = el('button', 'link-btn bulk-toggle', m.filters.enableAll)
	bulk.type = 'button'

	const readRows = (rows: HTMLElement[]): SourceSetting[] =>
		rows.map((row) => ({
			enabled: row.querySelector<HTMLInputElement>('.check')?.checked === true,
			id: row.dataset.id ?? '',
		}))
	const read = () => readRows(rowsOf())
	const visible = () => readRows(rowsOf().filter((row) => !row.hidden))

	const syncBulk = () => {
		const shown = visible()
		bulk.disabled = shown.length === 0
		const disable = shown.length && shown.every((s) => s.enabled)
		bulk.textContent = list.classList.contains('is-filtered')
			? disable
				? m.filters.disableShown
				: m.filters.enableShown
			: disable
				? m.filters.disableAll
				: m.filters.enableAll
	}

	const applyFilter = (): void => {
		const query = sourceSearch(search.value)
		const filtered = query.active || languages.active
		const clear = languages.active ? m.filters.clearFilters : m.filters.clearSearch
		const wasFiltered = list.classList.contains('is-filtered')
		list.classList.toggle('is-filtered', filtered)
		const groups = new Set<GroupId>()
		let matches = 0
		for (const row of rowsOf()) {
			const source = sourceById(row.dataset.id ?? '')
			if (!source) continue
			const hide = !languages.matches(source.language) || !query.matches(source)
			if (row.hidden !== hide) row.hidden = hide
			if (!row.hidden) {
				matches += 1
				groups.add(source.group)
			}
			if (!filtered && !wasFiltered) continue
			const handle = row.querySelector<HTMLButtonElement>('.handle')
			if (handle && (handle.disabled !== filtered || handle.title !== clear)) {
				handle.disabled = filtered
				handle.title = filtered ? clear : m.filters.drag
			}
		}
		for (const [id, header] of headers) header.hidden = !groups.has(id)
		empty.hidden = matches > 0
		empty.textContent = filtered ? m.filters.noMatches : m.filters.notYet
		searchNote.hidden = !filtered || matches === 0
		searchNote.textContent = filtered
			? `${matches === 1 ? m.filters.one : message(m.filters.many, { n: matches })} ${clear}.`
			: ''
		syncBulk()
		options.onFilter?.(filtered, matches)
	}

	search.addEventListener('input', applyFilter)

	const setAll = (enabled: boolean): void => {
		const changed: string[] = []
		for (const row of rowsOf()) {
			if (row.hidden) continue
			const check = row.querySelector<HTMLInputElement>('.check')
			const id = row.dataset.id
			if (!check || !id || check.checked === enabled) continue
			check.checked = enabled
			changed.push(id)
		}
		recordHeatFor(changed, enabled ? HEAT.enable : HEAT.disable)
		syncBulk()
		options.onChange(read())
	}
	bulk.onclick = () => setAll(!visible().every((setting) => setting.enabled))

	const announce = (row: HTMLElement): void => {
		const rows = rowsOf()
		const position = rows.indexOf(row) + 1
		const name = row.querySelector('.src-name')?.textContent ?? ''
		live.textContent = message(m.filters.position, { name, position, total: rows.length })
	}

	const toggle = (check: HTMLInputElement): void => {
		check.checked = !check.checked
		check.dispatchEvent(new Event('change', { bubbles: true }))
	}

	let tap: { x: number; y: number; moved: boolean; canceled: boolean } | null = null

	list.addEventListener('pointerdown', (event) => {
		if (!event.isPrimary) return
		tap = { x: event.clientX, y: event.clientY, moved: false, canceled: false }
	})

	list.addEventListener('pointermove', (event) => {
		if (!tap || !event.isPrimary) return
		if (Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > SLOP_PX) tap.moved = true
	})

	const tapToggle = (event: PointerEvent): void => {
		const state = tap
		tap = null
		if (!state || state.moved || !event.isPrimary) return
		if (list.classList.contains('is-sorting')) return
		const target = event.target as Element | null
		if (target?.closest('button')) return
		const check = target?.closest<HTMLElement>('.src')?.querySelector<HTMLInputElement>('.check')
		if (check) toggle(check)
	}

	list.addEventListener('pointercancel', tapToggle)

	list.addEventListener('pointerup', tapToggle)

	list.addEventListener('click', (event) => {
		const target = event.target as Element | null
		if (target?.closest('button')) return
		const check = target?.closest<HTMLElement>('.src')?.querySelector<HTMLInputElement>('.check')
		if (!check) return
		if (event.detail === 0 && target === check) return
		event.preventDefault()
		if (event.detail === 0) toggle(check)
	})

	list.addEventListener('change', (event) => {
		const row = (event.target as Element).closest<HTMLElement>('.src')
		const input = event.target
		const id = row?.dataset.id
		if (id && input instanceof HTMLInputElement) {
			recordHeat(id, input.checked ? HEAT.enable : HEAT.disable)
		}
		syncBulk()
		options.onChange(read())
		if (id && input instanceof HTMLInputElement && input.matches('.check') && input.checked) {
			options.onEnable?.(id)
		}
	})
	enableReorder(list, {
		...(options.grouped
			? {
					constrain: (dragged: HTMLElement, other: HTMLElement) =>
						dragged.dataset.group === other.dataset.group,
				}
			: {}),
		onChange: () => options.onChange(read()),
		onMove: (row) => {
			announce(row)
			options.onActive?.(row.dataset.id ?? null)
		},
		scroller: options.scroller,
		onActive: (id) => options.onActive?.(id),
		onSortEnd: () => {
			options.onActive?.(null)
			if (!pendingRefresh) return
			pendingRefresh = false
			options.refresh?.()
		},
	})

	return {
		artwork,
		nodes: [list, empty, live, sourceSuggestion()],
		search,
		searchWrap,
		languageFilter: languages.element,
		bulk,
		visible,
		setAll,
		read,
		render(sources, window = 'day') {
			if (list.classList.contains('is-sorting')) {
				pendingRefresh = true
				return
			}
			const temps = temperatures(window)
			const max = Math.max(0, ...sources.map(({ id }) => temps.get(id) ?? 0))
			const existing = new Map(rowsOf().map((row) => [row.dataset.id, row]))
			const sequence: HTMLElement[] = []
			const cooling =
				window === 'all'
					? m.time.forever
					: message(m.time.halfLife, { duration: WINDOW_LABELS[window] })
			const pushRow = (setting: SourceSetting): void => {
				const source = sourceById(setting.id)
				if (!source) return
				const fraction = max > 0 ? (temps.get(setting.id) ?? 0) / max : 0
				const previous = existing.get(setting.id)
				const row = previous ?? renderRow(source, setting.enabled, options.grouped, prefix)
				if (previous) {
					const check = row.querySelector<HTMLInputElement>('.check')
					if (check) check.checked = setting.enabled
					existing.delete(setting.id)
				}
				const heat = temps.get(setting.id) ?? 0
				const gauge = row.querySelector<HTMLElement>('.src-thermo')
				gauge?.classList.toggle('is-cold', !temps.has(setting.id))
				gauge?.setAttribute(
					'aria-label',
					message(m.time.temperature, { value: decimal.format(heat), cooling })
				)
				const filter = row.querySelector<HTMLButtonElement>('.src-filter')
				if (filter) updateFilter(filter, source)
				const svg = gauge?.querySelector<SVGElement>('.thermo')
				if (svg) svg.style.setProperty('--heat', String(fraction))
				else {
					artwork.load(row, () => {
						const badge = row.querySelector<HTMLElement>('.badge')
						if (badge) mountBadgeIcon(badge, source)
						gauge?.append(thermo(fraction))
						filter?.append(icon('filter'))
						row.querySelector('.handle')?.append(icon('grip'))
					})
				}
				sequence.push(row)
			}
			if (options.grouped) {
				for (const group of GROUPS) {
					const members = sources.filter((setting) => sourceById(setting.id)?.group === group.id)
					if (members.length === 0) continue
					let header = headers.get(group.id)
					if (!header) {
						header = el('li', 'src-group')
						header.dataset.group = group.id
						header.style.setProperty('--group-color', group.color)
						header.append(el('span', 'src-dot'), el('h3', undefined, group.label))
						headers.set(group.id, header)
					}
					sequence.push(header)
					for (const setting of members) pushRow(setting)
				}
			} else {
				for (const setting of sources) pushRow(setting)
			}
			for (const row of existing.values()) {
				artwork.forget(row)
				row.remove()
			}
			let anchor = list.firstElementChild
			if (!anchor) list.append(...sequence)
			else {
				for (const child of sequence) {
					if (child === anchor) anchor = anchor.nextElementSibling
					else list.insertBefore(child, anchor)
				}
			}
			applyFilter()
		},
	}
}
