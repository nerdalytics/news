import { m, message } from '../../i18n/index.ts'
import { sourceSearch } from '../../source-search.ts'
import { sourceById } from '../../sources/index.ts'
import type { GroupId } from '../../sources/types.ts'
import { MAX_SEARCH_LENGTH } from '../../validation.ts'
import { el } from '../dom.ts'
import { createLanguageFilter } from '../language-filter.ts'
import { rowsOf } from './rows.ts'

function searchControls(prefix: string, onChange: () => void) {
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
	const languages = createLanguageFilter(onChange)
	searchWrap.append(searchLabel, search, languages.element, searchNote)
	search.addEventListener('input', onChange)
	return { search, searchWrap, languages, searchNote }
}

function updateHandle(row: HTMLElement, filtered: boolean, clear: string): void {
	const handle = row.querySelector<HTMLButtonElement>('.handle')
	if (handle && (handle.disabled !== filtered || handle.title !== clear)) {
		handle.disabled = filtered
		handle.title = filtered ? clear : m.filters.drag
	}
}

function filterRows(
	list: HTMLElement,
	headers: ReadonlyMap<GroupId, HTMLElement>,
	query: ReturnType<typeof sourceSearch>,
	languages: ReturnType<typeof createLanguageFilter>,
	clear: string
) {
	const filtered = query.active || languages.active
	const wasFiltered = list.classList.contains('is-filtered')
	list.classList.toggle('is-filtered', filtered)
	const groups = new Set<GroupId>()
	let matches = 0
	for (const row of rowsOf(list)) {
		const source = sourceById(row.dataset.id ?? '')
		if (!source) continue
		const hide = !languages.matches(source.language) || !query.matches(source)
		if (row.hidden !== hide) row.hidden = hide
		if (!row.hidden) {
			matches += 1
			groups.add(source.group)
		}
		if (filtered || wasFiltered) updateHandle(row, filtered, clear)
	}
	for (const [id, header] of headers) header.hidden = !groups.has(id)
	return { filtered, matches }
}

export function sourceFilter(
	list: HTMLElement,
	prefix: string,
	headers: ReadonlyMap<GroupId, HTMLElement>,
	onFilter: (filtered: boolean, matches: number) => void
) {
	const empty = el('p', 'src-empty')
	empty.setAttribute('role', 'status')
	empty.hidden = true
	const { search, searchWrap, languages, searchNote } = searchControls(prefix, applyFilter)
	function applyFilter(): void {
		const clear = languages.active ? m.filters.clearFilters : m.filters.clearSearch
		const { filtered, matches } = filterRows(
			list,
			headers,
			sourceSearch(search.value),
			languages,
			clear
		)
		empty.hidden = matches > 0
		empty.textContent = filtered ? m.filters.noMatches : m.filters.notYet
		searchNote.hidden = !filtered || matches === 0
		searchNote.textContent = filtered
			? `${matches === 1 ? m.filters.one : message(m.filters.many, { n: matches })} ${clear}.`
			: ''
		onFilter(filtered, matches)
	}
	return { search, searchWrap, searchNote, languageFilter: languages.element, empty, applyFilter }
}
